from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.core.errors import conflict
from app.models import Candidate, StageEvent
from app.routers.hr_candidates import _out, get_candidate
from app.schemas.candidates import CandidateOut
from app.schemas.pipeline import BulkAction, BulkResult, CandidatePatch, StageChange, StageEventOut
from app.services import pipeline
from app.tenancy import DB, HR

router = APIRouter(prefix="/hr/candidates", tags=["hr: pipeline"])


@router.patch("/{candidate_id}/stage", response_model=CandidateOut)
def update_stage(candidate_id: int, body: StageChange, ctx: HR, db: DB) -> CandidateOut:
    cand = get_candidate(db, ctx, candidate_id)
    try:
        pipeline.change_stage(
            db,
            cand,
            body.stage,
            reason=body.reason,
            rejection_reason=body.rejection_reason,
            by_user_id=ctx.principal.user_id,
        )
    except pipeline.StageError as exc:
        raise conflict(str(exc)) from exc
    db.flush()
    db.refresh(cand)
    return _out(cand)


@router.get("/{candidate_id}/history", response_model=list[StageEventOut])
def history(candidate_id: int, ctx: HR, db: DB) -> list[StageEventOut]:
    cand = get_candidate(db, ctx, candidate_id)
    rows = db.scalars(
        select(StageEvent)
        .where(StageEvent.candidate_id == cand.id, StageEvent.workspace_id == ctx.workspace_id)
        .order_by(StageEvent.at, StageEvent.id)
    )
    return [StageEventOut.model_validate(e, from_attributes=True) for e in rows]


@router.patch("/{candidate_id}", response_model=CandidateOut)
def patch_candidate(candidate_id: int, body: CandidatePatch, ctx: HR, db: DB) -> CandidateOut:
    cand = get_candidate(db, ctx, candidate_id)
    for field, value in body.model_dump(exclude_unset=True).items():
        if field in ("languages", "certifications") and value is None:
            value = []
        setattr(cand, field, value)
    db.flush()
    db.refresh(cand)
    return _out(cand)


@router.post("/bulk", response_model=BulkResult)
def bulk(body: BulkAction, ctx: HR, db: DB) -> BulkResult:
    ids = list(dict.fromkeys(body.candidate_ids))
    found = {
        c.id: c
        for c in db.scalars(
            select(Candidate).where(
                Candidate.workspace_id == ctx.workspace_id, Candidate.id.in_(ids)
            )
        )
    }
    if body.action == "export":
        return BulkResult(
            action="export",
            candidates=[_out(found[i]) for i in ids if i in found],
            skipped=[i for i in ids if i not in found],
        )
    target = {"reject": "rejected", "shortlist": "shortlisted"}.get(body.action, body.stage)
    if target is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="stage is required")
    updated, skipped = 0, []
    for cid in ids:
        cand = found.get(cid)
        if cand is None:
            skipped.append(cid)
            continue
        try:
            with db.begin_nested():
                if pipeline.change_stage(
                    db,
                    cand,
                    target,
                    reason=body.reason,
                    rejection_reason=body.rejection_reason,
                    by_user_id=ctx.principal.user_id,
                ):
                    updated += 1
                else:
                    skipped.append(cid)
        except pipeline.StageError:
            skipped.append(cid)
    return BulkResult(action=body.action, updated=updated, skipped=skipped)
