"""Verify Supabase Auth access tokens (asymmetric keys published at the project's JWKS URL)."""

import re
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any, Literal, Protocol
from uuid import UUID

import jwt

from app.core.config import get_settings
from app.core.errors import unauthorized

AccountType = Literal["hr", "candidate"]
ACCOUNT_TYPES: tuple[AccountType, ...] = ("hr", "candidate")

# Longest name, role or company we keep.
DETAIL_MAX = 120


def tidy(text: str) -> str:
    """One line with single spaces, without characters Postgres can't store."""
    return " ".join(text.replace("\0", "").split())


# The wording a job seeker agreed to is named by its date.
CONSENT_VERSION = r"\d{4}-\d{2}-\d{2}"

# Asymmetric algorithms only: an HS256 token signed with a guessed secret is always rejected.
ALLOWED_ALGORITHMS = ["ES256", "RS256", "EdDSA"]


@dataclass(frozen=True)
class CVConsent:
    """A job seeker's agreement to how their CV is used: which wording, and when."""

    version: str
    at: datetime


@dataclass(frozen=True)
class Principal:
    user_id: UUID
    email: str | None
    account_type: AccountType | None
    cv_consent: CVConsent | None = None
    # When this session began with a code or link from the person's email, if it did.
    email_proved_at: datetime | None = None
    # Which of the person's sign-ins this is (its id in Supabase's auth.sessions).
    session_id: UUID | None = None
    # What they typed at sign-up (or Google gave us). They can edit these claims themselves, so
    # they are only ever starting values for their own details, never used to decide access.
    name: str = ""
    company: str = ""
    job_title: str = ""


class KeyResolver(Protocol):
    def __call__(self, token: str) -> Any: ...


class TokenVerifier:
    def __init__(self, resolve_key: KeyResolver, issuer: str, audience: str) -> None:
        self._resolve_key = resolve_key
        self._issuer = issuer
        self._audience = audience

    def verify(self, token: str) -> Principal:
        try:
            claims = jwt.decode(
                token,
                self._resolve_key(token),
                algorithms=ALLOWED_ALGORITHMS,
                audience=self._audience,
                issuer=self._issuer,
                options={"require": ["exp", "sub", "aud", "iss"]},
            )
            user_id = UUID(claims["sub"])
        except (jwt.PyJWTError, ValueError, KeyError) as exc:
            raise unauthorized("Your session is invalid or has expired. Sign in again.") from exc

        if claims.get("role") != "authenticated":
            raise unauthorized("Your session is invalid or has expired. Sign in again.")

        app_meta = claims.get("app_metadata") or {}
        said = claims.get("user_metadata")
        said = said if isinstance(said, dict) else {}
        account_type = app_meta.get("account_type")
        return Principal(
            user_id=user_id,
            email=claims.get("email"),
            account_type=account_type if account_type in ACCOUNT_TYPES else None,
            cv_consent=_consent(app_meta.get("cv_consent")),
            email_proved_at=_email_proved_at(claims.get("amr")),
            session_id=_session_id(claims.get("session_id")),
            name=_said(said.get("name")) or _said(said.get("full_name")),
            company=_said(said.get("company")),
            job_title=_said(said.get("job_title")),
        )


def _said(value: Any) -> str:
    return tidy(value)[:DETAIL_MAX].strip() if isinstance(value, str) else ""


def _consent(claim: Any) -> CVConsent | None:
    """The agreement given at email sign-up (stamped by the database, see migration 0007)."""
    if not isinstance(claim, dict) or not isinstance(claim.get("at"), str):
        return None
    version = claim.get("version")
    if not isinstance(version, str) or not re.fullmatch(CONSENT_VERSION, version):
        return None
    try:
        at = datetime.fromisoformat(claim["at"])
    except ValueError:
        return None
    return CVConsent(version, at) if at.tzinfo else None


def _session_id(claim: Any) -> UUID | None:
    try:
        return UUID(claim)
    except (ValueError, TypeError, AttributeError):
        return None


def _email_proved_at(amr: Any) -> datetime | None:
    """Supabase lists how a session began in `amr`; "otp" is a code or link it emailed. The
    time stays the same when the token is refreshed."""
    times = [
        m["timestamp"]
        for m in (amr if isinstance(amr, list) else [])
        if isinstance(m, dict) and m.get("method") == "otp" and type(m.get("timestamp")) is int
    ]
    return datetime.fromtimestamp(max(times), UTC) if times else None


@lru_cache
def get_token_verifier() -> TokenVerifier:
    settings = get_settings()
    jwks = jwt.PyJWKClient(settings.jwks_url, cache_keys=True, lifespan=600)
    return TokenVerifier(
        resolve_key=lambda token: jwks.get_signing_key_from_jwt(token).key,
        issuer=settings.jwt_issuer,
        audience=settings.jwt_audience,
    )
