"""Profiles and workspaces. The first request from an HR user creates their workspace."""

import hashlib
import hmac
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import delete, exists, func, select, text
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
# The sign-up form gets the same words from the database (address_problem, migration 0014).
EMAIL_IN_USE = 'This email is already in use. Adding "+" or dots doesn\'t make it a new address.'


def _default_workspace_name(email: str | None) -> str:
    local = (email or "").split("@")[0].strip()
    return f"{local}'s workspace"[:120] if local else "My workspace"


def _scrambled(part: str) -> str:
    """Keyed, so nobody can find out whose it is by hashing a list of addresses."""
    key = get_settings().supabase_secret_key.get_secret_value().encode()
    return hmac.new(key, f"deleted.{part}".encode(), hashlib.sha256).hexdigest()


def _fingerprints(db: Session, user_id: UUID, *emails: str | None) -> set[str]:
    """One for the person, and one for each inbox whichever way its address is written."""
    marks = {_scrambled(f"user:{user_id}")}
    for email in emails:
        if mark := db.scalar(select(func.ot_private.email_fingerprint(email))):
            marks.add(mark)
    return marks


# Supabase's own list of accounts decides, not our profiles: an account whose owner confirmed the
# email and never chose a side has no profile. If two were confirmed, the one in use counts, then
# the one confirmed first, so that they can't both be refused.
_INBOX_TAKEN = text(
    """
    SELECT EXISTS (
      SELECT 1 FROM ot_private.accounts_at(:email) other
      LEFT JOIN ot_private.accounts_at(:email) me ON me.user_id = :me
      WHERE other.user_id <> :me AND other.confirmed_at IS NOT NULL
        AND (EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = other.user_id)
             OR (other.confirmed_at, other.user_id) < (me.confirmed_at, me.user_id))
    )
    """
)


def _lock_inboxes(db: Session, *emails: str | None) -> None:
    """Until this transaction ends, nobody else can join with, or delete, these inboxes."""
    keys = {db.scalar(select(func.ot_private.email_key(e))) for e in emails if e}
    for key in sorted(k for k in keys if k):
        db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(key, 0))))


def refuse_if_not_new(db: Session, principal: Principal) -> None:
    """410 for someone who deleted their account in the last seven days. Also stops a device
    that is still signed in from bringing the account back. 409 if their inbox already has an
    account, under this address or another way of writing it."""
    marks = _fingerprints(db, principal.user_id, principal.email)
    if principal.email:  # how addresses were kept until migration 0014
        marks.add(_scrambled(f"email:{principal.email.strip().lower()}"))
    until = db.scalar(
        select(func.max(DeletedAccount.until)).where(
            DeletedAccount.fingerprint.in_(marks), DeletedAccount.until > func.now()
        )
    )
    if until is not None:
        raise account_deleted(until)
    if principal.email and db.scalar(
        _INBOX_TAKEN, {"email": principal.email, "me": principal.user_id}
    ):
        raise conflict(EMAIL_IN_USE)


def check_new_email(db: Session, user_id: UUID, email: str) -> None:
    """Before Supabase is asked to change someone's email, because it sends the new address a
    link even when the database then refuses the change."""
    if problem := db.scalar(select(func.ot_private.address_problem(email, user_id))):
        raise conflict(problem)


def needs_password(db: Session, user_id: UUID) -> bool:
    """Joined by email and hasn't chosen a password yet: the one typed before the email was
    confirmed is dropped (migration 0014)."""
    return bool(
        db.scalar(
            text(
                "SELECT coalesce(encrypted_password, '') = '' "
                "AND NOT coalesce(raw_app_meta_data -> 'providers' @> '[\"google\"]', false) "
                "FROM auth.users WHERE id = :id"
            ),
            {"id": user_id},
        )
    )


def _insert_profile(db: Session, principal: Principal, account_type: AccountType) -> None:
    created = db.scalar(
        insert(Profile)
        .values(user_id=principal.user_id, account_type=account_type, email=principal.email)
        .on_conflict_do_nothing(index_elements=[Profile.user_id])
        .returning(Profile.user_id)
    )
    # Check after inserting: the insert and the lock wait for a deletion, or another sign-up
    # with this inbox, that is still running, so its result is visible here. The error rolls
    # the new profile back.
    if created is not None:
        _lock_inboxes(db, principal.email)
        refuse_if_not_new(db, principal)


def _start_wait(db: Session, marks: set[str]) -> datetime:
    """Keep these from joining for seven days, counted from now. Returns when that ends."""
    stmt = insert(DeletedAccount).values(
        [{"fingerprint": m, "until": func.now() + REJOIN_AFTER} for m in sorted(marks)]
    )
    until = db.scalars(
        stmt.on_conflict_do_update(
            index_elements=[DeletedAccount.fingerprint], set_={"until": stmt.excluded.until}
        ).returning(DeletedAccount.until)
    ).all()
    enqueue(db, FORGET_DELETED, {}, max_attempts=10, delay=REJOIN_AFTER)
    return until[0]


def _change_email(db: Session, profile: Profile, email: str) -> None:
    """The address they leave can't open a new account for seven days, or changing it and
    joining again would reset the free limits."""
    old = db.scalar(select(func.ot_private.email_fingerprint(profile.email)))
    new = db.scalar(select(func.ot_private.email_fingerprint(email)))
    profile.email = email
    # A device that still has a token with the older address makes the two take turns for up to
    # an hour, so a wait that is already running is left alone.
    if old is not None and old != new:
        waiting = db.get(DeletedAccount, old)
        if waiting is None or waiting.until <= datetime.now(UTC):
            _start_wait(db, {old})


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
        _change_email(db, profile, principal.email)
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
    profile = db.get(Profile, user_id)
    # The token may be newer than the profile, so an address they just left counts too.
    emails = (principal.email, profile.email if profile else None)
    _lock_inboxes(db, *emails)
    marks = _fingerprints(db, user_id, *emails)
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
    until = _start_wait(db, marks)
    db.flush()
    return until


def forget_deleted(db: Session, _payload: dict[str, Any], _deps: WorkerDeps) -> None:
    db.execute(delete(DeletedAccount).where(DeletedAccount.until <= func.now()))
