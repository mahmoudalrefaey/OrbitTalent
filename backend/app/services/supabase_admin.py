"""Server-side calls to the Supabase Auth admin API.

Uses the secret key, so it only ever runs on the server, never in the browser.
"""

from functools import lru_cache
from typing import Any, Protocol
from uuid import UUID

import httpx

from app.core.config import get_settings


class AuthAdmin(Protocol):
    def merge_app_metadata(self, user_id: UUID, data: dict[str, Any]) -> None: ...

    def delete_user(self, user_id: UUID) -> None: ...


class SupabaseAuthAdmin:
    def __init__(self, base_url: str, secret_key: str) -> None:
        self._url = f"{base_url.rstrip('/')}/auth/v1/admin/users"
        self._headers = {"apikey": secret_key, "Authorization": f"Bearer {secret_key}"}

    def merge_app_metadata(self, user_id: UUID, data: dict[str, Any]) -> None:
        # Supabase Auth merges app_metadata keys into the existing object.
        res = httpx.put(
            f"{self._url}/{user_id}",
            json={"app_metadata": data},
            headers=self._headers,
            timeout=10,
        )
        res.raise_for_status()

    def delete_user(self, user_id: UUID) -> None:
        res = httpx.delete(f"{self._url}/{user_id}", headers=self._headers, timeout=10)
        if res.status_code != 404:  # already gone is fine
            res.raise_for_status()


@lru_cache
def get_auth_admin() -> AuthAdmin:
    s = get_settings()
    return SupabaseAuthAdmin(s.supabase_url, s.supabase_secret_key.get_secret_value())
