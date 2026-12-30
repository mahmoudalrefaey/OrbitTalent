"""A job seeker's own profile. Every query is scoped to the signed-in person, and no HR
route reads these tables."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert

from app.core.config import get_settings
from app.core.errors import conflict, not_found
from app.models import ProfileFill
from app.routers.me_coach import get_cv, storage_down
from app.schemas.base import WaitingOut
from app.schemas.profile import (
    CandidateProfileOut,
    Facts,
    FillIn,
    FillOut,
    ProfilePatch,
    SharingIn,
)
from app.services import candidate_profile, coach, queue
from app.services.accounts import renew_cv_consent
from app.services.photo import BadPhoto, tidy_photo
from app.services.storage import (
    JPEG_MIME,
    Storage,
    StorageNotFound,
    StorageUnavailable,
    get_storage,
)
from app.tenancy import DB, Candidate, CandidateContext

router = APIRouter(prefix="/me/profile", tags=["profile"])
Files = Annotated[Storage, Depends(get_storage)]


def _out(db: DB, ctx: CandidateContext) -> CandidateProfileOut:
    mine = candidate_profile.read(db, ctx.user_id)
    fill = db.get(ProfileFill, ctx.user_id, populate_existing=True)
    out = None
    if fill is not None:
        key = coach.fill_key(ctx.user_id, fill.document_id)
        waiting = queue.waiting(db, [key]).get(key)
        out = FillOut(
            cv_id=fill.document_id,
            status=fill.status,  # type: ignore[arg-type]
            error=fill.error,
            suggested=candidate_profile.compare(fill.suggested, mine)
            if fill.status == "ready" and fill.suggested
            else None,
            waiting=WaitingOut.model_validate(waiting, from_attributes=True) if waiting else None,
        )
    return CandidateProfileOut(
        **mine.model_dump(),
        photo=candidate_profile.photo_name(candidate_profile.photo_path(db, ctx.user_id)),
        sharing=candidate_profile.sharing(db, ctx.user_id),
        fill=out,
    )


@router.get("", response_model=CandidateProfileOut)
def read_profile(ctx: Candidate, db: DB) -> CandidateProfileOut:
    return _out(db, ctx)


@router.patch("", response_model=CandidateProfileOut)
def save_profile(body: ProfilePatch, ctx: Candidate, db: DB) -> CandidateProfileOut:
    candidate_profile.save(db, ctx.user_id, body)
    return _out(db, ctx)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def clear_profile(ctx: Candidate, db: DB) -> Response:
    candidate_profile.clear(db, ctx.user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/sharing", response_model=CandidateProfileOut)
def change_sharing(body: SharingIn, ctx: Candidate, db: DB) -> CandidateProfileOut:
    """Make the profile public or private, and choose what others see."""
    candidate_profile.share(db, ctx.user_id, body)
    return _out(db, ctx)


NO_PHOTO = "You don't have a photo."


@router.get("/photo", response_class=Response, responses={200: {"content": {JPEG_MIME: {}}}})
def read_photo(ctx: Candidate, db: DB, storage: Files) -> Response:
    path = candidate_profile.photo_path(db, ctx.user_id)
    if path is None:
        raise not_found(NO_PHOTO)
    try:
        data = storage.get(path)
    except StorageNotFound as exc:
        raise not_found(NO_PHOTO) from exc
    except StorageUnavailable as exc:
        raise storage_down(exc) from exc
    return Response(data, media_type=JPEG_MIME, headers={"Cache-Control": "private, no-store"})


@router.put("/photo", response_model=CandidateProfileOut)
def save_photo(
    ctx: Candidate,
    db: DB,
    storage: Files,
    file: Annotated[UploadFile, File(description="A JPG or PNG, up to 5 MB")],
) -> CandidateProfileOut:
    limit = get_settings().upload_max_file_bytes
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"This photo is over {limit // (1024 * 1024)} MB. Choose a smaller one.",
        )
    try:
        clean = tidy_photo(data)
    except BadPhoto as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from exc
    path = f"u/{ctx.user_id}/{uuid.uuid4().hex}.jpg"
    try:
        storage.put(path, clean, JPEG_MIME)
    except StorageUnavailable as exc:
        raise storage_down(exc) from exc
    candidate_profile.set_photo(db, ctx.user_id, path)
    return _out(db, ctx)


@router.delete("/photo", response_model=CandidateProfileOut)
def remove_photo(ctx: Candidate, db: DB) -> CandidateProfileOut:
    candidate_profile.set_photo(db, ctx.user_id, None)
    return _out(db, ctx)


@router.post("/fill", response_model=CandidateProfileOut, status_code=status.HTTP_202_ACCEPTED)
def fill_from_cv(body: FillIn, ctx: Candidate, db: DB) -> CandidateProfileOut:
    """Read a CV for suggestions. Nothing is added to the profile until the person accepts."""
    doc = get_cv(db, ctx, body.cv_id)
    if doc.parse_status == "failed":
        raise conflict("We couldn't read this CV. Choose another one, or upload it again.")
    renew_cv_consent(db, ctx.user_id, body.cv_consent)
    fresh = {"document_id": doc.id, "status": "pending", "error": "", "suggested": None}
    db.execute(
        insert(ProfileFill)
        .values(user_id=ctx.user_id, **fresh)
        .on_conflict_do_update(index_elements=[ProfileFill.user_id], set_=fresh)
    )
    # The CV is part of the key, so choosing another one while the first is being read works.
    queue.enqueue(
        db,
        coach.FILL,
        {"user_id": str(ctx.user_id), "document_id": doc.id},
        dedupe_key=coach.fill_key(ctx.user_id, doc.id),
    )
    return _out(db, ctx)


@router.post("/fill/accept", response_model=CandidateProfileOut)
def accept_suggestions(body: Facts, ctx: Candidate, db: DB) -> CandidateProfileOut:
    candidate_profile.accept(db, ctx.user_id, body)
    return _out(db, ctx)


@router.delete("/fill", status_code=status.HTTP_204_NO_CONTENT)
def discard_suggestions(ctx: Candidate, db: DB) -> Response:
    db.execute(delete(ProfileFill).where(ProfileFill.user_id == ctx.user_id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)
