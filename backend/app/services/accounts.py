"""Profiles and workspaces. The first request from an HR user creates their workspace."""

import hashlib
import hmac
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import delete, exists, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, aliased

from app.core.config import get_settings
from app.core.errors import account_deleted, conflict, forbidden
from app.core.security import AccountType, Principal
from app.models import (
    AICache,
    CVDocument,
    DeletedAccount,
    Membership,
    Profile,
    QuotaCounter,
    UsageRecord,
    Workspace,
)
from app.services import candidate_profile, coach
from app.services.candidates import enqueue_object_deletion
from app.services.queue import enqueue
from app.services.worker_deps import WorkerDeps

# After deleting an account, how long before the same person can join again.
REJOIN_AFTER = timedelta(days=7)
FORGET_DELETED = "forget_deleted_accounts"


def _default_workspace_name(email: str | None) -> str:
    local = (email or "").split("@")[0].strip()
    return f"{local}'s workspace"[:120] if local else "My workspace"


def _fingerprints(user_id: UUID, email: str | None) -> list[str]:
    """Keyed, so nobody can find out whose they are by hashing a list of addresses."""
    key = get_settings().supabase_secret_key.get_secret_value().encode()
    parts = [f"user:{user_id}"]
    if email and email.strip():
        parts.append(f"email:{email.strip().lower()}")
    return [hmac.new(key, f"deleted.{p}".encode(), hashlib.sha256).hexdigest() for p in parts]


def refuse_if_deleted(db: Session, principal: Principal) -> None:
    """410 for someone who deleted their account in the last seven days. Also stops a device
    that is still signed in from bringing the account back."""
    until = db.scalar(
        select(func.max(DeletedAccount.until)).where(
            DeletedAccount.fingerprint.in_(_fingerprints(principal.user_id, principal.email)),
            DeletedAccount.until > func.now(),
        )
    )
    if until is not None:
        raise account_deleted(until)


def _insert_profile(db: Session, principal: Principal, account_type: AccountType) -> None:
    created = db.scalar(
        insert(Profile)
        .values(user_id=principal.user_id, account_type=account_type, email=principal.email)
        .on_conflict_do_nothing(index_elements=[Profile.user_id])
        .returning(Profile.user_id)
    )
    # Check after inserting: the insert waits for a deletion that is still running, so its
    # result is visible here. The error rolls the new profile back.
    if created is not None:
        refuse_if_deleted(db, principal)


def renew_cv_consent(db: Session, user_id: UUID, version: str) -> None:
    """A job seeker agreed again, under a newer notice. The date is kept as proof."""
    profile = db.get(Profile, user_id, with_for_update=True)
    if profile is not None and version > (profile.cv_consent_version or ""):
        profile.cv_consent_at = datetime.now(UTC)
        profile.cv_consent_version = version


# The first notice that says the AI may see the address of a job seeker's own website.
WEBSITES_NOTICE = "2027-01-02"


def _websites_too(profile: Profile) -> None:
    """Joining under that notice includes the website. People who joined before are asked."""
    if (profile.cv_consent_version or "") >= WEBSITES_NOTICE:
        profile.websites_agreed_at = profile.cv_consent_at


def claim_account_type(
    db: Session, principal: Principal, account_type: AccountType, cv_consent: str | None = None
) -> Profile:
    """Record the user's one-time account type choice, and a job seeker's agreement to how
    their CV is used. The profile primary key serialises concurrent attempts, so two quick
    requests can never set two different types."""
    _insert_profile(db, principal, account_type)
    profile = db.get(Profile, principal.user_id, with_for_update=True)
    assert profile is not None
    if profile.account_type != account_type:
        raise conflict("Your account type is already set and can't be changed.")
    if cv_consent and account_type == "candidate" and profile.cv_consent_at is None:
        profile.cv_consent_at = datetime.now(UTC)
        profile.cv_consent_version = cv_consent
        _websites_too(profile)
    return profile


def ensure_profile(db: Session, principal: Principal) -> Profile:
    """Return the user's profile, creating it (and an HR user's workspace) on first use."""
    if principal.account_type is None:
        raise forbidden("Choose whether you are hiring or job hunting first.")

    _insert_profile(db, principal, principal.account_type)
    # Lock the row: a concurrent first request waits here, then sees the workspace we create.
    profile = db.get(Profile, principal.user_id, with_for_update=True)
    assert profile is not None

    if profile.account_type != principal.account_type:
        raise forbidden("Your account type doesn't match your session. Sign in again.")
    if principal.email and profile.email != principal.email:
        profile.email = principal.email
    if profile.name is None and principal.name:
        profile.name = principal.name
    if profile.job_title is None and principal.job_title and profile.account_type == "hr":
        profile.job_title = principal.job_title
    if (
        profile.account_type == "candidate"
        and profile.cv_consent_at is None
        and principal.cv_consent is not None
    ):
        profile.cv_consent_at = principal.cv_consent.at
        profile.cv_consent_version = principal.cv_consent.version
        _websites_too(profile)

    if profile.account_type == "hr" and profile.default_workspace_id is None:
        workspace = Workspace(name=principal.company or _default_workspace_name(principal.email))
        db.add(workspace)
        db.flush()
        db.add(Membership(workspace_id=workspace.id, user_id=principal.user_id, role="admin"))
        profile.default_workspace_id = workspace.id
        db.flush()
    return profile


def get_membership(db: Session, principal: Principal, workspace_id: int) -> Membership | None:
    return db.scalar(
        select(Membership).where(
            Membership.workspace_id == workspace_id, Membership.user_id == principal.user_id
        )
    )


def delete_account_data(db: Session, principal: Principal) -> datetime:
    """Remove everything a person owns: a job seeker's CVs and results, or a hiring team's
    workspace with its jobs and CVs. Related rows (chunks, assessments, candidates, scores,
    usage) go with them. Files are removed by the worker, so a Storage hiccup can't leave the
    account half-deleted. A workspace that other people still use stays. Returns when the
    person can join again."""
    user_id = principal.user_id
    mine, others = aliased(Membership), aliased(Membership)
    workspaces = db.scalars(
        select(mine.workspace_id).where(
            mine.user_id == user_id,
            ~exists().where(others.workspace_id == mine.workspace_id, others.user_id != user_id),
        )
    ).all()
    paths = db.scalars(
        delete(CVDocument)
        .where((CVDocument.user_id == user_id) | CVDocument.workspace_id.in_(workspaces))
        .returning(CVDocument.storage_path)
    ).all()
    enqueue_object_deletion(db, list(paths))
    candidate_profile.clear(db, user_id)
    owners = [coach.owner_key(user_id), *(f"ws:{w}" for w in workspaces)]
    db.execute(delete(AICache).where(AICache.owner.in_(owners)))
    db.execute(delete(UsageRecord).where(UsageRecord.user_id == user_id))
    db.execute(
        delete(QuotaCounter).where(
            ((QuotaCounter.scope == "user") & (QuotaCounter.key == str(user_id)))
            | (
                (QuotaCounter.scope == "workspace")
                & QuotaCounter.key.in_([str(w) for w in workspaces])
            )
        )
    )
    db.execute(delete(Profile).where(Profile.user_id == user_id))
    db.execute(delete(Membership).where(Membership.user_id == user_id))
    db.execute(delete(Workspace).where(Workspace.id.in_(workspaces)))
    stmt = insert(DeletedAccount).values(
        [
            {"fingerprint": f, "until": func.now() + REJOIN_AFTER}
            for f in _fingerprints(user_id, principal.email)
        ]
    )
    until = db.scalars(
        stmt.on_conflict_do_update(
            index_elements=[DeletedAccount.fingerprint], set_={"until": stmt.excluded.until}
        ).returning(DeletedAccount.until)
    ).all()
    enqueue(db, FORGET_DELETED, {}, max_attempts=10, delay=REJOIN_AFTER)
    db.flush()
    return until[0]


def forget_deleted(db: Session, _payload: dict[str, Any], _deps: WorkerDeps) -> None:
    db.execute(delete(DeletedAccount).where(DeletedAccount.until <= func.now()))
