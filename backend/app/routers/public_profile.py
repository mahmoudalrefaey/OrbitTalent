"""Profiles that job seekers made public. No sign-in: whoever has the link can read them.
A private profile and one that never existed get the same answer."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Response

from app.core.errors import not_found
from app.routers.me_coach import storage_down
from app.schemas.profile import PublicProfileOut
from app.services import candidate_profile
from app.services.storage import (
    JPEG_MIME,
    Storage,
    StorageNotFound,
    StorageUnavailable,
    get_storage,
)
from app.tenancy import DB

router = APIRouter(prefix="/public/profiles", tags=["public"])
Slug = Annotated[str, Path(max_length=32)]
NOT_PUBLIC = "This profile isn't public."
# Only people who were given the link should find it, not search engines.
HEADERS = {"X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store"}


@router.get("/{slug}", response_model=PublicProfileOut)
def read_public_profile(slug: Slug, db: DB, response: Response) -> PublicProfileOut:
    found = candidate_profile.public(db, slug)
    if found is None:
        raise not_found(NOT_PUBLIC)
    response.headers.update(HEADERS)
    return found


@router.get("/{slug}/photo", response_class=Response, responses={200: {"content": {JPEG_MIME: {}}}})
def read_public_photo(slug: Slug, db: DB, storage: Annotated[Storage, Depends(get_storage)]):
    path = candidate_profile.public_photo(db, slug)
    if path is None:
        raise not_found(NOT_PUBLIC)
    try:
        data = storage.get(path)
    except StorageNotFound as exc:
        raise not_found(NOT_PUBLIC) from exc
    except StorageUnavailable as exc:
        raise storage_down(exc) from exc
    return Response(data, media_type=JPEG_MIME, headers=HEADERS)
