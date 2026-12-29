"""Profiles and workspaces. The first request from an HR user creates their workspace."""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.errors import conflict, forbidden
from app.core.security import AccountType, Principal
from app.models import Membership, Profile, Workspace


def _default_workspace_name(email: str | None) -> str:
    local = (email or "").split("@")[0].strip()
    return f"{local}'s workspace"[:120] if local else "My workspace"


def claim_account_type(
    db: Session, principal: Principal, account_type: AccountType, cv_consent: str | None = None
) -> Profile:
    """Record the user's one-time account type choice, and a job seeker's agreement to how
    their CV is used. The profile primary key serialises concurrent attempts, so two quick
    requests can never set two different types."""
    db.execute(
        insert(Profile)
        .values(user_id=principal.user_id, account_type=account_type, email=principal.email)
        .on_conflict_do_nothing(index_elements=[Profile.user_id])
    )
    profile = db.get(Profile, principal.user_id, with_for_update=True)
    assert profile is not None
    if profile.account_type != account_type:
        raise conflict("Your account type is already set and can't be changed.")
    if cv_consent and account_type == "candidate" and profile.cv_consent_at is None:
        profile.cv_consent_at = datetime.now(UTC)
        profile.cv_consent_version = cv_consent
    return profile


def ensure_profile(db: Session, principal: Principal) -> Profile:
    """Return the user's profile, creating it (and an HR user's workspace) on first use."""
    if principal.account_type is None:
        raise forbidden("Choose whether you are hiring or job hunting first.")

    db.execute(
        insert(Profile)
        .values(
            user_id=principal.user_id,
            account_type=principal.account_type,
            email=principal.email,
        )
        .on_conflict_do_nothing(index_elements=[Profile.user_id])
    )
    # Lock the row: a concurrent first request waits here, then sees the workspace we create.
    profile = db.get(Profile, principal.user_id, with_for_update=True)
    assert profile is not None

    if profile.account_type != principal.account_type:
        raise forbidden("Your account type doesn't match your session. Sign in again.")
    if principal.email and profile.email != principal.email:
        profile.email = principal.email
    if (
        profile.account_type == "candidate"
        and profile.cv_consent_at is None
        and principal.cv_consent is not None
    ):
        profile.cv_consent_at = principal.cv_consent.at
        profile.cv_consent_version = principal.cv_consent.version

    if profile.account_type == "hr" and profile.default_workspace_id is None:
        workspace = Workspace(name=_default_workspace_name(principal.email))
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
