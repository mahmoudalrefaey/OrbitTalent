from typing import Annotated, Self
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select

from app.core.security import CONSENT_VERSION, AccountType, Principal
from app.models import Membership, Workspace
from app.schemas.base import Out
from app.services.accounts import claim_account_type, ensure_profile
from app.services.supabase_admin import AuthAdmin, get_auth_admin
from app.tenancy import DB, get_principal

router = APIRouter(prefix="/me", tags=["me"])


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
