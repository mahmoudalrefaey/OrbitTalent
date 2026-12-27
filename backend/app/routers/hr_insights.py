import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select

from app.models import Candidate
from app.routers.hr_candidates import _out
from app.routers.hr_jobs import get_job
from app.schemas.insights import (
    Analytics,
    CompareItem,
    Overview,
    SearchHit,
    SearchRequest,
    SearchResult,
)
from app.services import analytics
from app.services import search as search_service
from app.services.ai.gemini import LLM, get_llm
from app.tenancy import DB, HR

router = APIRouter(prefix="/hr", tags=["hr: insights"])


@router.post("/candidates/search", response_model=SearchResult)
def search(
    body: SearchRequest, ctx: HR, db: DB, llm: Annotated[LLM, Depends(get_llm)]
) -> SearchResult:
    if body.job_id is not None:
        get_job(db, ctx, body.job_id)
    total, rows, mode = search_service.search(
        db, llm, ctx.workspace_id, str(ctx.principal.user_id), body
    )
    results = [
        SearchHit(
            **_out(c).model_dump(),
            relevance=h.relevance if h else None,
            snippet=h.snippet if h else None,
        )
        for c, h in rows
    ]
    return SearchResult(total=total, results=results, mode=mode)


@router.get("/candidates/compare", response_model=list[CompareItem])
def compare(ctx: HR, db: DB, ids: Annotated[str, Query(max_length=200)]) -> list[CompareItem]:
    try:
        wanted = list(dict.fromkeys(int(x) for x in ids.split(",") if x.strip()))
    except ValueError:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "ids must be numbers") from None
    if not 2 <= len(wanted) <= 5:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Compare 2 to 5 candidates.")
    found = {
        c.id: c
        for c in db.scalars(
            select(Candidate).where(
                Candidate.workspace_id == ctx.workspace_id, Candidate.id.in_(wanted)
            )
        )
    }
    return [
        CompareItem(**_out(found[i]).model_dump(), coverage=found[i].coverage or [])
        for i in wanted
        if i in found
    ]


@router.get("/jobs/{job_id}/analytics", response_model=Analytics)
def job_analytics(job_id: int, ctx: HR, db: DB) -> Analytics:
    return analytics.job_analytics(db, ctx.workspace_id, get_job(db, ctx, job_id))


@router.get("/analytics/overview", response_model=Overview)
def overview(ctx: HR, db: DB) -> Overview:
    return analytics.overview(db, ctx.workspace_id)


@router.get("/jobs/{job_id}/analytics/export")
def export(job_id: int, ctx: HR, db: DB) -> Response:
    job = get_job(db, ctx, job_id)
    name = re.sub(r"[^A-Za-z0-9_-]+", "-", job.title).strip("-")[:60] or "job"
    return Response(
        content=analytics.export_csv(db, ctx.workspace_id, job),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{name}-candidates.csv"'},
    )
