import hashlib
import logging
import re
import uuid
from collections.abc import Sequence
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError

from app.core.config import get_settings
from app.core.errors import conflict, not_found
from app.models import Candidate, CVDocument
from app.routers.hr_jobs import get_job
from app.schemas.base import WaitingOut
from app.schemas.candidates import (
    CandidateDetailOut,
    CandidateOut,
    CandidateStage,
    RejectedFile,
    ScoreStatus,
    UploadResult,
)
from app.services import parsing, pipeline, queue, quotas
from app.services.candidates import enqueue_object_deletion, enqueue_processing, queue_key
from app.services.storage import MIME_BY_KIND, Storage, StorageUnavailable, get_storage
from app.tenancy import DB, HR, HRContext

log = logging.getLogger(__name__)

router = APIRouter(prefix="/hr", tags=["hr: candidates"])

DUPLICATE = "This CV is already in this job."


def get_candidate(db: DB, ctx: HRContext, candidate_id: int) -> Candidate:
    cand = db.scalar(
        select(Candidate).where(
            Candidate.id == candidate_id, Candidate.workspace_id == ctx.workspace_id
        )
    )
    if cand is None:
        raise not_found("Candidate not found")
    return cand


def _out(c: Candidate, waiting: queue.Waiting | None = None) -> CandidateOut:
    out = CandidateOut.model_validate(c, from_attributes=True)
    if waiting is not None:
        out.waiting = WaitingOut.model_validate(waiting, from_attributes=True)
    return out


def _outs(db: DB, cands: Sequence[Candidate]) -> list[CandidateOut]:
    """Candidates with their retry state, looked up in one query."""
    waiting = queue.waiting(db, (queue_key(c.id) for c in cands))
    return [_out(c, waiting.get(queue_key(c.id))) for c in cands]


def clean_filename(name: str | None) -> str:
    base = re.split(r"[\\/]", name or "")[-1]
    base = "".join(ch for ch in base if ch.isprintable()).strip()
    return base[:200] or "cv"


def _best_effort_delete(storage: Storage, paths: list[str]) -> None:
    try:
        storage.delete(paths)
    except Exception:
        log.exception("could not remove %d uploaded objects after a failed upload", len(paths))


@router.post(
    "/jobs/{job_id}/candidates", response_model=UploadResult, status_code=status.HTTP_201_CREATED
)
def upload_cvs(
    job_id: int,
    files: Annotated[list[UploadFile], File(description="PDF or DOCX CVs")],
    ctx: HR,
    db: DB,
    storage: Annotated[Storage, Depends(get_storage)],
) -> UploadResult:
    s = get_settings()
    job = get_job(db, ctx, job_id)
    if job.status == "archived":
        raise conflict("This job is archived. Reopen it to add CVs.")
    if job.status != "ready":
        raise conflict("Save the job's criteria before uploading CVs.")
    if len(files) > s.upload_max_files:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Upload at most {s.upload_max_files} files at a time.",
        )

    rejected: list[RejectedFile] = []
    accepted: list[tuple[str, parsing.DocKind, bytes, str]] = []
    seen: set[str] = set()
    limit_mb = s.upload_max_file_bytes // (1024 * 1024)
    for f in files:
        name = clean_filename(f.filename)
        data = f.file.read(s.upload_max_file_bytes + 1)
        if len(data) > s.upload_max_file_bytes:
            rejected.append(RejectedFile(filename=name, reason=f"Larger than {limit_mb} MB."))
            continue
        try:
            kind = parsing.sniff(data)
        except parsing.UnsupportedFile as exc:
            rejected.append(RejectedFile(filename=name, reason=str(exc)))
            continue
        sha = hashlib.sha256(data).hexdigest()
        if sha in seen:
            rejected.append(RejectedFile(filename=name, reason="The same file appears twice."))
            continue
        seen.add(sha)
        accepted.append((name, kind, data, sha))

    if accepted:
        existing = set(
            db.scalars(
                select(Candidate.document_sha256).where(
                    Candidate.job_id == job.id,
                    Candidate.document_sha256.in_([a[3] for a in accepted]),
                )
            )
        )
        for item in [a for a in accepted if a[3] in existing]:
            rejected.append(RejectedFile(filename=item[0], reason=DUPLICATE))
        accepted = [a for a in accepted if a[3] not in existing]
    if not accepted:
        return UploadResult(created=[], rejected=rejected)

    limit = [quotas.cv_upload_limit(ctx.workspace_id)]
    quotas.consume(limit, amount=len(accepted))  # 429 if this batch doesn't fit
    used = len(accepted)

    uploaded: list[str] = []
    try:
        for _name, kind, data, _sha in accepted:
            path = f"ws/{ctx.workspace_id}/{uuid.uuid4().hex}.{kind}"
            storage.put(path, data, MIME_BY_KIND[kind])
            uploaded.append(path)
    except StorageUnavailable as exc:
        log.warning("CV upload to storage failed: %s", exc)
        _best_effort_delete(storage, uploaded)
        quotas.refund(limit, amount=used)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="File storage is unavailable right now. Please try again shortly.",
        ) from exc

    created: list[Candidate] = []
    orphaned: list[str] = []
    for (name, kind, data, sha), path in zip(accepted, uploaded, strict=True):
        try:
            with db.begin_nested():
                doc = CVDocument(
                    workspace_id=ctx.workspace_id,
                    storage_path=path,
                    filename=name,
                    kind=kind,
                    size_bytes=len(data),
                    sha256=sha,
                )
                db.add(doc)
                db.flush()
                cand = Candidate(
                    workspace_id=ctx.workspace_id,
                    job_id=job.id,
                    document_id=doc.id,
                    document_sha256=sha,
                    filename=name,
                )
                db.add(cand)
                db.flush()
        except IntegrityError:  # the same CV landed in this job concurrently
            rejected.append(RejectedFile(filename=name, reason=DUPLICATE))
            orphaned.append(path)
            continue
        pipeline.record(
            db, cand, None, "new", reason="CV uploaded", by_user_id=ctx.principal.user_id
        )
        created.append(cand)

    enqueue_processing(db, [c.id for c in created])
    enqueue_object_deletion(db, orphaned)
    try:
        db.commit()
    except Exception:
        _best_effort_delete(storage, uploaded)
        quotas.refund(limit, amount=used)
        raise
    if orphaned:
        quotas.refund(limit, amount=len(orphaned))
    for c in created:
        db.refresh(c)
    return UploadResult(created=[_out(c) for c in created], rejected=rejected)


@router.get("/jobs/{job_id}/candidates", response_model=list[CandidateOut])
def list_candidates(
    job_id: int,
    ctx: HR,
    db: DB,
    response: Response,
    stage: CandidateStage | None = None,
    score_status: ScoreStatus | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[CandidateOut]:
    job = get_job(db, ctx, job_id)
    where = [Candidate.workspace_id == ctx.workspace_id, Candidate.job_id == job.id]
    if stage:
        where.append(Candidate.stage == stage)
    if score_status:
        where.append(Candidate.score_status == score_status)
    total = db.scalar(select(func.count()).select_from(Candidate).where(*where)) or 0
    rows = db.scalars(
        select(Candidate)
        .where(*where)
        .order_by(Candidate.created_at.desc(), Candidate.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    response.headers["X-Total-Count"] = str(total)
    return _outs(db, rows)


@router.get("/candidates/{candidate_id}", response_model=CandidateDetailOut)
def read_candidate(candidate_id: int, ctx: HR, db: DB) -> CandidateDetailOut:
    cand = get_candidate(db, ctx, candidate_id)
    doc = db.get(CVDocument, cand.document_id)
    return CandidateDetailOut(
        **_outs(db, [cand])[0].model_dump(),
        parsed_text=(doc.text if doc else "") or "",
        coverage=cand.coverage or [],
        evaluation=cand.evaluation,
    )


@router.delete("/candidates/{candidate_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_candidate(candidate_id: int, ctx: HR, db: DB) -> Response:
    cand = get_candidate(db, ctx, candidate_id)
    # Deleting the document removes the candidate and its chunks (FK cascade); the file in
    # Storage is removed by the worker, so a Storage hiccup can't block the delete.
    paths = db.scalars(
        delete(CVDocument)
        .where(CVDocument.id == cand.document_id, CVDocument.workspace_id == ctx.workspace_id)
        .returning(CVDocument.storage_path)
    ).all()
    db.expunge(cand)
    enqueue_object_deletion(db, list(paths))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/candidates/{candidate_id}/retry", response_model=CandidateOut)
def retry_candidate(candidate_id: int, ctx: HR, db: DB) -> CandidateOut:
    cand = get_candidate(db, ctx, candidate_id)
    if cand.score_status != "failed":
        raise conflict("Only failed CVs can be retried.")
    cand.score_status = "pending"
    cand.error = ""
    doc = db.get(CVDocument, cand.document_id)
    if doc is not None and doc.parse_status == "failed":
        doc.parse_status = "pending"
        doc.parse_error = ""
    enqueue_processing(db, [cand.id])
    db.flush()
    db.refresh(cand)
    return _out(cand)


@router.post("/jobs/{job_id}/rescore")
def rescore_job(job_id: int, ctx: HR, db: DB) -> dict[str, int]:
    """Re-run the cascade for every CV in the job (e.g. after editing its criteria).
    Unchanged inputs are answered from the AI cache, so they cost nothing."""
    job = get_job(db, ctx, job_id)
    if job.status != "ready":
        raise conflict("Save the job's criteria before re-scoring.")
    ids = list(
        db.scalars(
            select(Candidate.id).where(
                Candidate.workspace_id == ctx.workspace_id,
                Candidate.job_id == job.id,
                Candidate.score_status != "processing",
            )
        )
    )
    if ids:
        db.query(Candidate).filter(Candidate.id.in_(ids)).update(
            {"score_status": "pending", "error": ""}, synchronize_session=False
        )
        enqueue_processing(db, ids)
    return {"queued": len(ids)}
