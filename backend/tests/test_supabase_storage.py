"""Real Supabase Storage (local CLI stack). Runs only when OT_IT_SUPABASE_URL and
OT_IT_SUPABASE_SECRET_KEY are set (see backend/README.md); skipped otherwise."""

import os
import uuid

import pytest

from app.services.storage import PDF_MIME, StorageNotFound, SupabaseStorage

URL = os.environ.get("OT_IT_SUPABASE_URL", "")
SECRET = os.environ.get("OT_IT_SUPABASE_SECRET_KEY", "")

pytestmark = [
    pytest.mark.supabase,
    pytest.mark.skipif(not (URL and SECRET), reason="local Supabase not set up"),
]


def test_private_bucket_round_trip():
    store = SupabaseStorage(URL, SECRET, f"it-{uuid.uuid4().hex[:8]}")
    assert (
        store.ensure_bucket(file_size_limit=1024 * 1024, allowed_mime_types=[PDF_MIME]) == "created"
    )
    assert (
        store.ensure_bucket(file_size_limit=1024 * 1024, allowed_mime_types=[PDF_MIME]) == "updated"
    )
    path = f"ws/1/{uuid.uuid4().hex}.pdf"
    store.put(path, b"%PDF-1.7 test", PDF_MIME)
    assert store.get(path) == b"%PDF-1.7 test"
    store.delete([path])
    with pytest.raises(StorageNotFound):
        store.get(path)
    # Leave no test bucket behind.
    import httpx

    hdr = {"apikey": SECRET, "Authorization": f"Bearer {SECRET}"}
    httpx.delete(f"{URL}/storage/v1/bucket/{store._bucket}", headers=hdr, timeout=10)
