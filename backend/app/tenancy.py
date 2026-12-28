"""Request context. Every HR query is scoped by HRContext.workspace_id and every candidate
query by CandidateContext.user_id; routes never take an owner id from the client."""

from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.errors import forbidden, unauthorized
from app.core.security import Principal, TokenVerifier, get_token_verifier
from app.services.accounts import ensure_profile, get_membership

_bearer = HTTPBearer(auto_error=False)


def get_principal(
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    verifier: Annotated[TokenVerifier, Depends(get_token_verifier)],
) -> Principal:
    if creds is None or creds.scheme.lower() != "bearer" or not creds.credentials:
        raise unauthorized()
    return verifier.verify(creds.credentials)


@dataclass(frozen=True)
class HRContext:
    principal: Principal
    workspace_id: int
    role: str

    @property
    def is_admin(self) -> bool:
        return self.role == "admin"


@dataclass(frozen=True)
class CandidateContext:
    principal: Principal

    @property
    def user_id(self) -> UUID:
        return self.principal.user_id


def require_hr(
    principal: Annotated[Principal, Depends(get_principal)],
    db: Annotated[Session, Depends(get_db)],
) -> HRContext:
    if principal.account_type != "hr":
        raise forbidden("This part of Orbit Talent is for hiring teams.")
    profile = ensure_profile(db, principal)
    assert profile.default_workspace_id is not None
    membership = get_membership(db, principal, profile.default_workspace_id)
    if membership is None:
        raise forbidden("You're not a member of this workspace.")
    return HRContext(
        principal=principal, workspace_id=membership.workspace_id, role=membership.role
    )


def require_candidate(
    principal: Annotated[Principal, Depends(get_principal)],
    db: Annotated[Session, Depends(get_db)],
) -> CandidateContext:
    if principal.account_type != "candidate":
        raise forbidden("This part of Orbit Talent is for job seekers.")
    ensure_profile(db, principal)
    return CandidateContext(principal=principal)


HR = Annotated[HRContext, Depends(require_hr)]
Candidate = Annotated[CandidateContext, Depends(require_candidate)]
DB = Annotated[Session, Depends(get_db)]
