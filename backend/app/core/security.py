"""Verify Supabase Auth access tokens (asymmetric keys published at the project's JWKS URL)."""

from dataclasses import dataclass
from functools import lru_cache
from typing import Any, Literal, Protocol
from uuid import UUID

import jwt

from app.core.config import get_settings
from app.core.errors import unauthorized

AccountType = Literal["hr", "candidate"]
ACCOUNT_TYPES: tuple[AccountType, ...] = ("hr", "candidate")

# Asymmetric algorithms only: an HS256 token signed with a guessed secret is always rejected.
ALLOWED_ALGORITHMS = ["ES256", "RS256", "EdDSA"]


@dataclass(frozen=True)
class Principal:
    user_id: UUID
    email: str | None
    account_type: AccountType | None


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
        account_type = app_meta.get("account_type")
        return Principal(
            user_id=user_id,
            email=claims.get("email"),
            account_type=account_type if account_type in ACCOUNT_TYPES else None,
        )


@lru_cache
def get_token_verifier() -> TokenVerifier:
    settings = get_settings()
    jwks = jwt.PyJWKClient(settings.jwks_url, cache_keys=True, lifespan=600)
    return TokenVerifier(
        resolve_key=lambda token: jwks.get_signing_key_from_jwt(token).key,
        issuer=settings.jwt_issuer,
        audience=settings.jwt_audience,
    )
