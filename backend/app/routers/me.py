import logging
from datetime import UTC, datetime, timedelta
from typing import Annotated, Self
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select

from app.core.errors import REJOIN_HEADER, forbidden
from app.core.security import CONSENT_VERSION, AccountType, Principal
from app.models import Membership, Workspace
from app.schemas.base import Out
from app.services.accounts import (
    claim_account_type,
    delete_account_data,
    ensure_profile,
    refuse_if_deleted,
)
from app.services.supabase_admin import AuthAdmin, get_auth_admin
from app.tenancy import DB, get_principal

log = logging.getLogger(__name__)

router = APIRouter(prefix="/me", tags=["me"])

# How long after entering the code from their email a person can delete their account.
DELETE_WINDOW = timedelta(minutes=10)


class WorkspaceOut(Out):
    id: int
    name: str
    role: str


class MeOut(Out):
    user_id: UUID
    email: str | None
    account_type: AccountType | None
    # True until the user has chosen "I'm hiring" or "I'm job hunting" (e.g. after Google sign-in).
    needs_account_type: bool
    workspace: WorkspaceOut | None


class AccountTypeIn(BaseModel):
    account_type: AccountType
    # The date of the wording a job seeker ticked. Required for job seekers.
    cv_consent: str | None = Field(None, pattern=f"^{CONSENT_VERSION}$")

    @model_validator(mode="after")
    def job_seekers_must_agree(self) -> Self:
        if self.account_type == "candidate" and not self.cv_consent:
            raise ValueError("Tick the box to agree to how your CV is used.")
        return self


class AccountTypeOut(Out):
    account_type: AccountType
    # The client must refresh its session so the new claim appears in the access token.
    refresh_session: bool = True


@router.get("", response_model=MeOut)
def read_me(principal: Annotated[Principal, Depends(get_principal)], db: DB) -> MeOut:
    if principal.account_type is None:
        refuse_if_deleted(db, principal)
        return MeOut(
            user_id=principal.user_id,
            email=principal.email,
            account_type=None,
            needs_account_type=True,
            workspace=None,
        )
    profile = ensure_profile(db, principal)
    workspace = None
    if profile.default_workspace_id is not None:
        row = db.execute(
            select(Workspace.id, Workspace.name, Membership.role)
            .join(Membership, Membership.workspace_id == Workspace.id)
            .where(
                Workspace.id == profile.default_workspace_id,
                Membership.user_id == principal.user_id,
            )
        ).first()
        if row is not None:
            workspace = WorkspaceOut(id=row.id, name=row.name, role=row.role)
    return MeOut(
        user_id=principal.user_id,
        email=principal.email,
        account_type=principal.account_type,
        needs_account_type=False,
        workspace=workspace,
    )


@router.post("/account-type", response_model=AccountTypeOut)
def choose_account_type(
    body: AccountTypeIn,
    principal: Annotated[Principal, Depends(get_principal)],
    db: DB,
    admin: Annotated[AuthAdmin, Depends(get_auth_admin)],
) -> AccountTypeOut:
    if principal.account_type is not None:
        if principal.account_type == body.account_type:
            return AccountTypeOut(account_type=body.account_type, refresh_session=False)
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Your account type is already set and can't be changed."
        )
    claim_account_type(db, principal, body.account_type, body.cv_consent)
    admin.merge_app_metadata(principal.user_id, {"account_type": body.account_type})
    return AccountTypeOut(account_type=body.account_type)


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    principal: Annotated[Principal, Depends(get_principal)],
    db: DB,
    admin: Annotated[AuthAdmin, Depends(get_auth_admin)],
) -> Response:
    """Delete the account for good, sign-in included. Being signed in isn't enough: the
    session must have just started with a code from the person's email."""
    proved = principal.email_proved_at
    if proved is None or datetime.now(UTC) - proved > DELETE_WINDOW:
        raise forbidden("Enter the code we email you to delete your account.")
    rejoin_from = delete_account_data(db, principal)
    try:
        admin.delete_user(principal.user_id)  # before commit: if it fails, nothing is deleted
    except Exception as exc:
        log.warning("could not delete auth user: %s", exc)
        db.rollback()
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="We couldn't delete your account right now. Nothing was removed; try again.",
        ) from exc
    return Response(
        status_code=status.HTTP_204_NO_CONTENT,
        headers={REJOIN_HEADER: rejoin_from.isoformat()},
    )
