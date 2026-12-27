import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import delete, func, select

from app.core.errors import conflict, not_found
from app.models import Candidate, CVDocument, Job, JobCriteria
from app.schemas.jobs import (
    CriteriaIn,
    CriteriaOut,
    CriteriaProposal,
    ExtractIn,
    JobCreate,
    JobDetailOut,
    JobOut,
    JobUpdate,
)
from app.services import criteria as criteria_service
from app.services import quotas, usage
from app.services.ai.gemini import LLM, AIUnavailable, get_llm
from app.services.candidates import enqueue_object_deletion
from app.tenancy import DB, HR, HRContext

log = logging.getLogger(__name__)

router = APIRouter(prefix="/hr/jobs", tags=["hr: jobs"])

# Allowed status changes via PATCH. draft -> ready happens by saving criteria.
TRANSITIONS = {
    ("draft", "archived"),
    ("ready", "archived"),
    ("archived", "ready"),
}


def get_job(db: DB, ctx: HRContext, job_id: int) -> Job:
    """The only way routes load a job: always filtered by the caller's workspace."""
    job = db.scalar(select(Job).where(Job.id == job_id, Job.workspace_id == ctx.workspace_id))
    if job is None:
        raise not_found("Job not found")
    return job


def _out(job: Job, candidate_count: int = 0) -> JobOut:
    out = JobOut.model_validate(job, from_attributes=True)
    out.candidate_count = candidate_count
    return out


def _candidate_counts(db: DB, workspace_id: int, job_ids: list[int]) -> dict[int, int]:
    if not job_ids:
        return {}
    rows = db.execute(
        select(Candidate.job_id, func.count())
        .where(Candidate.workspace_id == workspace_id, Candidate.job_id.in_(job_ids))
        .group_by(Candidate.job_id)
    ).all()
    return {job_id: n for job_id, n in rows}


def _criteria_out(crit: JobCriteria) -> CriteriaOut:
    return CriteriaOut.model_validate(crit, from_attributes=True)


@router.get("", response_model=list[JobOut])
def list_jobs(ctx: HR, db: DB) -> list[JobOut]:
    jobs = db.scalars(
        select(Job).where(Job.workspace_id == ctx.workspace_id).order_by(Job.created_at.desc())
    ).all()
    counts = _candidate_counts(db, ctx.workspace_id, [j.id for j in jobs])
    return [_out(j, counts.get(j.id, 0)) for j in jobs]


@router.post("", response_model=JobOut, status_code=status.HTTP_201_CREATED)
def create_job(body: JobCreate, ctx: HR, db: DB) -> JobOut:
    job = Job(workspace_id=ctx.workspace_id, title=body.title.strip(), jd_text=body.jd_text)
    db.add(job)
    db.flush()
    db.refresh(job)
    return _out(job)


@router.get("/{job_id}", response_model=JobDetailOut)
def read_job(job_id: int, ctx: HR, db: DB) -> JobDetailOut:
    job = get_job(db, ctx, job_id)
    crit = db.scalar(select(JobCriteria).where(JobCriteria.job_id == job.id))
    count = _candidate_counts(db, ctx.workspace_id, [job.id]).get(job.id, 0)
    return JobDetailOut(
        **_out(job, count).model_dump(), criteria=_criteria_out(crit) if crit else None
    )


@router.patch("/{job_id}", response_model=JobOut)
def update_job(job_id: int, body: JobUpdate, ctx: HR, db: DB) -> JobOut:
    job = get_job(db, ctx, job_id)
    if body.title is not None:
        job.title = body.title.strip()
    if body.jd_text is not None:
        job.jd_text = body.jd_text
    if body.status is not None and body.status != job.status:
        if (job.status, body.status) not in TRANSITIONS:
            raise conflict(f"A {job.status} job can't be moved to {body.status}.")
        if body.status == "ready":
            has_criteria = db.scalar(select(JobCriteria.id).where(JobCriteria.job_id == job.id))
            if not has_criteria:
                raise conflict("Save the job's criteria before opening it.")
        job.status = body.status
    db.flush()
    db.refresh(job)
    return _out(job)


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_job(job_id: int, ctx: HR, db: DB) -> Response:
    job = get_job(db, ctx, job_id)
    # Remove the job's CV documents (cascading to candidates and chunks) and queue the files
    # for deletion from Storage.
    paths = db.scalars(
        delete(CVDocument)
        .where(
            CVDocument.workspace_id == ctx.workspace_id,
            CVDocument.id.in_(select(Candidate.document_id).where(Candidate.job_id == job.id)),
        )
        .returning(CVDocument.storage_path)
    ).all()
    enqueue_object_deletion(db, list(paths))
    db.delete(job)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{job_id}/extract-criteria", response_model=CriteriaProposal)
def extract_criteria(
    job_id: int,
    body: ExtractIn,
    ctx: HR,
    db: DB,
    llm: Annotated[LLM, Depends(get_llm)],
) -> CriteriaProposal:
    """Propose criteria from the job description. Saves nothing: a failed or poor extraction
    can never overwrite criteria HR already reviewed (audit fix)."""
    job = get_job(db, ctx, job_id)
    jd_text = body.jd_text or job.jd_text
    limits = quotas.hr_ai_limits(
        ctx.workspace_id, str(ctx.principal.user_id), per_minute_metric="extract"
    )
    try:
        with quotas.reserved(limits):
            proposal, result = criteria_service.extract(llm, job.title, jd_text)
    except AIUnavailable as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    usage.record(
        db,
        purpose="extract_criteria",
        result=result,
        workspace_id=ctx.workspace_id,
        user_id=ctx.principal.user_id,
    )
    return CriteriaProposal(**proposal.model_dump(), model=result.model)


@router.put("/{job_id}/criteria", response_model=CriteriaOut)
def save_criteria(
    job_id: int,
    body: CriteriaIn,
    ctx: HR,
    db: DB,
    llm: Annotated[LLM, Depends(get_llm)],
) -> CriteriaOut:
    job = get_job(db, ctx, job_id)
    if job.status == "archived":
        raise conflict("Reopen the job before changing its criteria.")
    if not (body.required_skills or body.must_haves or body.preferred_skills):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Add at least one skill or must-have so candidates can be matched.",
        )
    crit = criteria_service.save(db, job, body)
    pending = criteria_service.missing_embeddings(db, job.id)
    if pending:
        # Best effort: if AI is busy or today's allowance is used up, the criteria are still
        # saved and the vectors are filled in later by the scoring worker.
        limits = quotas.hr_ai_limits(ctx.workspace_id, str(ctx.principal.user_id))
        try:
            with quotas.reserved(limits):
                criteria_service.embed(db, llm, pending)
        except AIUnavailable as exc:
            log.warning("requirement embedding deferred for job %s: %s", job.id, exc)
        except HTTPException as exc:
            if exc.status_code != status.HTTP_429_TOO_MANY_REQUESTS:
                raise
    return _criteria_out(crit)
