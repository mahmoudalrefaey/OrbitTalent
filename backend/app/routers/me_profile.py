"""A job seeker's private profile. Every query is scoped to the signed-in person, and no HR
route reads these tables."""

from fastapi import APIRouter, Response, status
from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert

from app.core.errors import conflict
from app.models import ProfileFill
from app.routers.me_coach import get_cv
from app.schemas.base import WaitingOut
from app.schemas.profile import CandidateProfileOut, Facts, FillIn, FillOut, ProfilePatch
from app.services import candidate_profile, coach, queue
from app.services.accounts import renew_cv_consent
from app.tenancy import DB, Candidate, CandidateContext

router = APIRouter(prefix="/me/profile", tags=["profile"])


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
    return CandidateProfileOut(**mine.model_dump(), fill=out)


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
