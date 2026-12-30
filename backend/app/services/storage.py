"""Private file storage (CVs and profile photos) in Supabase Storage.

Only the API talks to Storage, with the server-side secret key. Files live in one private
bucket under an owner prefix: `ws/<workspace id>/...` for HR uploads and `u/<user id>/...` for
the candidate coach. Nothing in the bucket is public.
"""

from functools import lru_cache
from typing import Protocol
from urllib.parse import quote

import httpx

from app.core.config import get_settings

PDF_MIME = "application/pdf"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
JPEG_MIME = "image/jpeg"
MIME_BY_KIND = {"pdf": PDF_MIME, "docx": DOCX_MIME}


class StorageUnavailable(Exception):
    """Storage could not be reached or failed; worth retrying later."""


class StorageNotFound(Exception):
    """The object does not exist."""


class Storage(Protocol):
    def put(self, path: str, data: bytes, content_type: str) -> None: ...

    def get(self, path: str) -> bytes: ...

    def delete(self, paths: list[str]) -> None: ...


class SupabaseStorage:
    TIMEOUT = 30

    def __init__(self, base_url: str, secret_key: str, bucket: str) -> None:
        self._base = f"{base_url.rstrip('/')}/storage/v1"
        self._bucket = bucket
        self._headers = {"apikey": secret_key, "Authorization": f"Bearer {secret_key}"}

    def _object_url(self, path: str, *, authenticated: bool = False) -> str:
        prefix = "object/authenticated" if authenticated else "object"
        return f"{self._base}/{prefix}/{self._bucket}/{quote(path)}"

    def _send(self, method: str, url: str, **kwargs) -> httpx.Response:
        try:
            res = httpx.request(
                method,
                url,
                headers={**self._headers, **kwargs.pop("headers", {})},
                timeout=self.TIMEOUT,
                **kwargs,
            )
        except httpx.HTTPError as exc:
            raise StorageUnavailable(f"storage request failed: {exc}") from exc
        if res.status_code >= 500:
            raise StorageUnavailable(f"storage returned {res.status_code}")
        return res

    def put(self, path: str, data: bytes, content_type: str) -> None:
        res = self._send(
            "POST",
            self._object_url(path),
            content=data,
            headers={"Content-Type": content_type, "x-upsert": "false"},
        )
        if res.status_code >= 400:
            raise StorageUnavailable(f"storage rejected the upload ({res.status_code})")

    def get(self, path: str) -> bytes:
        res = self._send("GET", self._object_url(path, authenticated=True))
        if res.status_code in (400, 404):
            # Supabase answers a missing object with 400 "Object not found" or 404.
            raise StorageNotFound(path)
        if res.status_code >= 400:
            raise StorageUnavailable(f"storage returned {res.status_code}")
        return res.content

    def delete(self, paths: list[str]) -> None:
        if not paths:
            return
        res = self._send("DELETE", f"{self._base}/object/{self._bucket}", json={"prefixes": paths})
        if res.status_code >= 400:
            raise StorageUnavailable(f"storage delete failed ({res.status_code})")

    def ensure_bucket(self, *, file_size_limit: int, allowed_mime_types: list[str]) -> str:
        """Create the private bucket, or bring an existing one's settings up to date."""
        body = {
            "public": False,
            "file_size_limit": file_size_limit,
            "allowed_mime_types": allowed_mime_types,
        }
        res = self._send(
            "POST", f"{self._base}/bucket", json={"id": self._bucket, "name": self._bucket, **body}
        )
        if res.status_code < 400:
            return "created"
        res = self._send("PUT", f"{self._base}/bucket/{self._bucket}", json=body)
        if res.status_code >= 400:
            raise StorageUnavailable(f"could not create or update bucket: {res.text[:200]}")
        return "updated"


def get_supabase_storage() -> SupabaseStorage:
    s = get_settings()
    return SupabaseStorage(
        s.supabase_url, s.supabase_secret_key.get_secret_value(), s.storage_bucket
    )


@lru_cache
def get_storage() -> Storage:
    return get_supabase_storage()
