import logging
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal, Self
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, StringConstraints, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import REJOIN_HEADER, forbidden
from app.core.security import CONSENT_VERSION, AccountType, Principal
from app.models import Membership, Profile, Workspace
from app.schemas.base import Detail, OptionalDetail, Out
from app.schemas.me import DeviceOut
from app.schemas.profile import AboutYouIn, GuideOut
from app.services import candidate_profile, devices, export, quotas
from app.services.accounts import (
    check_new_email,
    claim_account_type,
    delete_account_data,
    ensure_profile,
    needs_password,
    refuse_if_not_new,
    renew_cv_consent,
)
from app.services.storage import Storage, StorageUnavailable, get_storage
from app.services.supabase_admin import AuthAdmin, get_auth_admin
from app.tenancy import DB, Candidate, get_principal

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
    name: str
    # A hiring team member's own role, such as Recruiter. Empty if not given.
    job_title: str
    account_type: AccountType | None
    # True until the user has chosen "I'm hiring" or "I'm job hunting" (e.g. after Google sign-in).
    needs_account_type: bool
    # True until someone who joined by email has chosen a password. Only told with the line above.
    needs_password: bool = False
    # True until a job seeker has finished step 2 of joining.
    needs_about_you: bool = False
    welcomed: bool = False
    guide_hidden: bool = False
    workspace: WorkspaceOut | None


class MePatch(BaseModel):
    """Leave a field out to keep it as it is."""

    name: Detail = ""
    job_title: OptionalDetail = ""
    # For job seekers: they've seen the welcome, and whether the guide on Home is hidden.
    welcomed: Literal[True] = True
    guide_hidden: bool = False


class AccountTypeIn(BaseModel):
    account_type: AccountType
    # The date of the wording a job seeker ticked. Required for job seekers.
    cv_consent: str | None = Field(None, pattern=f"^{CONSENT_VERSION}$")

    @model_validator(mode="after")
    def job_seekers_must_agree(self) -> Self:
        if self.account_type == "candidate" and not self.cv_consent:
            raise ValueError("Tick the box to agree to how your CV is used.")
        return self


class NewEmailIn(BaseModel):
    email: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=254)]


class AccountTypeOut(Out):
    account_type: AccountType
    # The client must refresh its session so the new claim appears in the access token.
    refresh_session: bool = True


@router.get("", response_model=MeOut)
def read_me(principal: Annotated[Principal, Depends(get_principal)], db: DB) -> MeOut:
    if principal.account_type is None:
        refuse_if_not_new(db, principal)
        return MeOut(
            user_id=principal.user_id,
            email=principal.email,
            name=principal.name,
            job_title="",
            account_type=None,
            needs_account_type=True,
            needs_password=needs_password(db, principal.user_id),
            workspace=None,
        )
    return _me_out(db, principal, ensure_profile(db, principal))


def _me_out(db: Session, principal: Principal, profile: Profile) -> MeOut:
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
        name=profile.name or "",
        job_title=profile.job_title or "",
        account_type=principal.account_type,
        needs_account_type=False,
        needs_about_you=profile.account_type == "candidate" and profile.about_done_at is None,
        welcomed=profile.welcomed_at is not None,
        guide_hidden=profile.guide_hidden_at is not None,
        workspace=workspace,
    )


@router.patch("", response_model=MeOut)
def update_me(
    body: MePatch, principal: Annotated[Principal, Depends(get_principal)], db: DB
) -> MeOut:
    profile = ensure_profile(db, principal)
    if "name" in body.model_fields_set:
        profile.name = body.name
    if "job_title" in body.model_fields_set:
        if profile.account_type != "hr":
            raise forbidden("Only hiring teams have a role here.")
        profile.job_title = body.job_title
    if body.model_fields_set & {"welcomed", "guide_hidden"} and profile.account_type != "candidate":
        raise forbidden("Only job seekers have a guide.")
    if "welcomed" in body.model_fields_set:
        profile.welcomed_at = profile.welcomed_at or datetime.now(UTC)
    if "guide_hidden" in body.model_fields_set:
        profile.guide_hidden_at = datetime.now(UTC) if body.guide_hidden else None
    return _me_out(db, principal, profile)


@router.put("/about-you", response_model=MeOut)
def answer_about_you(body: AboutYouIn, ctx: Candidate, db: DB) -> MeOut:
    """Step 2 of joining. Each screen is saved on its own, so stopping halfway loses nothing."""
    answers = body.model_dump(exclude_unset=True, exclude={"cv_consent", "finish"})
    complete = candidate_profile.answer(db, ctx.user_id, answers)
    if body.finish and not complete:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Some answers are missing. Go back and add them."
        )
    renew_cv_consent(db, ctx.user_id, body.cv_consent)
    profile = ensure_profile(db, ctx.principal)
    if body.finish:
        profile.about_done_at = profile.about_done_at or datetime.now(UTC)
    return _me_out(db, ctx.principal, profile)


@router.get("/guide", response_model=GuideOut)
def read_guide(ctx: Candidate, db: DB) -> GuideOut:
    return candidate_profile.guide(db, ctx.user_id)


@router.get("/devices", response_model=list[DeviceOut])
def read_devices(
    principal: Annotated[Principal, Depends(get_principal)], db: DB
) -> list[DeviceOut]:
    return devices.signed_in(db, principal)


@router.delete("/devices/{device_id}", status_code=status.HTTP_204_NO_CONTENT)
def sign_out_device(
    device_id: UUID, principal: Annotated[Principal, Depends(get_principal)], db: DB
) -> Response:
    """The device's next refresh fails; until then its token works for up to an hour."""
    devices.sign_out(db, principal, device_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/export", response_class=StreamingResponse)
def export_my_data(
    principal: Annotated[Principal, Depends(get_principal)],
    db: DB,
    storage: Annotated[Storage, Depends(get_storage)],
) -> StreamingResponse:
    """A ZIP with everything we keep about the signed-in person."""
    profile = ensure_profile(db, principal)
    limit = [quotas.export_limit(str(principal.user_id))]
    quotas.consume(limit)
    try:
        file, size = export.build(db, storage, profile)
    except StorageUnavailable as exc:
        quotas.refund(limit)
        log.warning("storage unavailable: %s", exc)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="We couldn't collect your files right now. Please try again shortly.",
        ) from exc
    except BaseException:
        quotas.refund(limit)
        raise
    return StreamingResponse(
        export.chunks(file),
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{export.FILENAME}"',
            "Content-Length": str(size),
        },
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


@router.post("/email-check", status_code=status.HTTP_204_NO_CONTENT)
def check_email(
    body: NewEmailIn, principal: Annotated[Principal, Depends(get_principal)], db: DB
) -> Response:
    """409 if their email can't be changed to this one. Changing it is between them and Supabase."""
    check_new_email(db, principal.user_id, body.email)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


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
