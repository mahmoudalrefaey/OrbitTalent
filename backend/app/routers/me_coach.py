"""Job seeker CV coach: my CVs, assessments against pasted job descriptions, text-only
tailoring with a highlighted preview, export, and account deletion.

Every query is scoped to the signed-in user's id (CandidateContext), so another user's ids
return 404. None of these rows has a workspace, so no HR route can reach them.
"""

import hashlib
import json
import logging
import subprocess
import threading
import uuid
from collections import OrderedDict
from collections.abc import Sequence
from typing import Annotated, Any, Literal

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Path,
    Query,
    Response,
    UploadFile,
    status,
)
from sqlalchemy import delete, func, select

from app.core.config import get_settings
from app.core.errors import conflict, not_found
from app.models import (
    AICache,
    Assessment,
    CVDocument,
    Profile,
    QuotaCounter,
    TailoredCV,
    UsageRecord,
)
from app.routers.hr_candidates import clean_filename
from app.schemas.base import WaitingOut
from app.schemas.coach import (
    AssessmentDetailOut,
    AssessmentIn,
    AssessmentOut,
    CVDetailOut,
    CVOut,
    CVPatch,
    EditAction,
    EditOut,
    Highlight,
    PreviewOut,
    PreviewPage,
    TailoredOut,
    UsageOut,
)
from app.services import coach, parsing, queue, quotas
from app.services.candidates import enqueue_object_deletion
from app.services.convert import ConverterMissing, docx_to_pdf
from app.services.queue import enqueue
from app.services.storage import MIME_BY_KIND, Storage, StorageUnavailable, get_storage
from app.services.supabase_admin import AuthAdmin, get_auth_admin
from app.services.tailoring import spans
from app.tenancy import DB, Candidate, CandidateContext

log = logging.getLogger(__name__)

router = APIRouter(prefix="/me", tags=["coach"])

Version = Literal["original", "tailored"]
STORAGE_DOWN = "File storage is unavailable right now. Please try again shortly."


def _storage_down(exc: Exception) -> HTTPException:
    log.warning("storage unavailable: %s", exc)
    return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=STORAGE_DOWN)


# ============================================================================ lookups


def get_cv(db: DB, ctx: CandidateContext, cv_id: int) -> CVDocument:
    doc = db.scalar(
        select(CVDocument).where(CVDocument.id == cv_id, CVDocument.user_id == ctx.user_id)
    )
    if doc is None:
        raise not_found("CV not found")
    return doc


def get_assessment(db: DB, ctx: CandidateContext, assessment_id: int) -> Assessment:
    a = db.scalar(
        select(Assessment).where(Assessment.id == assessment_id, Assessment.user_id == ctx.user_id)
    )
    if a is None:
        raise not_found("Assessment not found")
    return a


def get_tailored(db: DB, ctx: CandidateContext, tailored_id: int) -> TailoredCV:
    t = db.scalar(
        select(TailoredCV).where(TailoredCV.id == tailored_id, TailoredCV.user_id == ctx.user_id)
    )
    if t is None:
        raise not_found("Tailored CV not found")
    return t


def _waiting(w: queue.Waiting | None) -> WaitingOut | None:
    return WaitingOut.model_validate(w, from_attributes=True) if w else None


def _cv_out(d: CVDocument, waiting: queue.Waiting | None = None) -> CVOut:
    out = CVOut.model_validate(d, from_attributes=True)
    out.waiting = _waiting(waiting)
    return out


def _cv_outs(db: DB, docs: Sequence[CVDocument]) -> list[CVOut]:
    waiting = queue.waiting(db, (coach.doc_key(d.id) for d in docs))
    return [_cv_out(d, waiting.get(coach.doc_key(d.id))) for d in docs]


def _a_out(a: Assessment, waiting: queue.Waiting | None = None) -> AssessmentOut:
    out = AssessmentOut.model_validate(a, from_attributes=True)
    out.waiting = _waiting(waiting)
    return out


def _a_outs(db: DB, rows: Sequence[Assessment]) -> list[AssessmentOut]:
    waiting = queue.waiting(db, (coach.assessment_key(a.id) for a in rows))
    return [_a_out(a, waiting.get(coach.assessment_key(a.id))) for a in rows]


def _t_out(t: TailoredCV, kind: str, *, db: DB | None = None) -> TailoredOut:
    """With db, also looks up whether the tailoring job is waiting to try again."""
    waiting = queue.waiting(db, [coach.tailored_key(t.id)]) if db is not None else {}
    return TailoredOut(
        waiting=_waiting(waiting.get(coach.tailored_key(t.id))),
        id=t.id,
        assessment_id=t.assessment_id,
        source_document_id=t.source_document_id,
        kind=kind,
        status=t.status,  # type: ignore[arg-type]
        error=t.error,
        edits=[EditOut.model_validate(e) for e in t.edits],
        created_at=t.created_at,
    )


def _read(storage: Storage, doc: CVDocument) -> bytes:
    try:
        return storage.get(doc.storage_path)
    except StorageUnavailable as exc:
        raise _storage_down(exc) from exc
    except Exception as exc:
        raise not_found("This CV's file is missing. Please upload it again.") from exc


# ============================================================================ usage


@router.get("/coach/usage", response_model=UsageOut)
def coach_usage(ctx: Candidate, db: DB) -> UsageOut:
    a_lim = quotas.coach_assessment_limit(str(ctx.user_id))
    t_lim = quotas.coach_tailoring_limit(str(ctx.user_id))
    used = dict(
        db.execute(
            select(QuotaCounter.metric, QuotaCounter.used).where(
                QuotaCounter.scope == "user",
                QuotaCounter.key == str(ctx.user_id),
                QuotaCounter.period == a_lim.period,
                QuotaCounter.metric.in_([a_lim.metric, t_lim.metric]),
            )
        ).all()
    )
    return UsageOut(
        assessments_used=used.get(a_lim.metric, 0),
        assessments_limit=a_lim.limit,
        tailorings_used=used.get(t_lim.metric, 0),
        tailorings_limit=t_lim.limit,
        period=a_lim.period,
    )


# ============================================================================ CVs


def _store_cv(
    db: DB,
    storage: Storage,
    ctx: CandidateContext,
    *,
    data: bytes,
    kind: str,
    filename: str,
    label: str | None,
    derived_from_id: int | None = None,
) -> CVDocument:
    s = get_settings()
    count = db.scalar(
        select(func.count()).select_from(CVDocument).where(CVDocument.user_id == ctx.user_id)
    )
    if (count or 0) >= s.coach_max_cvs:
        raise conflict(f"You can keep up to {s.coach_max_cvs} CVs. Delete one to add another.")
    path = f"u/{ctx.user_id}/{uuid.uuid4().hex}.{kind}"
    try:
        storage.put(path, data, MIME_BY_KIND[kind])
    except StorageUnavailable as exc:
        raise _storage_down(exc) from exc
    doc = CVDocument(
        user_id=ctx.user_id,
        storage_path=path,
        filename=filename,
        label=label,
        kind=kind,
        size_bytes=len(data),
        sha256=hashlib.sha256(data).hexdigest(),
        derived_from_id=derived_from_id,
    )
    db.add(doc)
    db.flush()
    enqueue(db, coach.PARSE, {"document_id": doc.id}, dedupe_key=coach.doc_key(doc.id))
    return doc


@router.post("/cvs", response_model=CVOut, status_code=status.HTTP_201_CREATED)
def upload_cv(
    ctx: Candidate,
    db: DB,
    storage: Annotated[Storage, Depends(get_storage)],
    file: Annotated[UploadFile, File(description="Your CV, PDF or DOCX")],
    label: Annotated[str | None, Form(max_length=120)] = None,
) -> CVOut:
    s = get_settings()
    data = file.file.read(s.upload_max_file_bytes + 1)
    if len(data) > s.upload_max_file_bytes:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Your CV is larger than {s.upload_max_file_bytes // (1024 * 1024)} MB.",
        )
    try:
        kind = parsing.sniff(data)
    except parsing.UnsupportedFile as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from exc
    doc = _store_cv(
        db,
        storage,
        ctx,
        data=data,
        kind=kind,
        filename=clean_filename(file.filename),
        label=(label or "").strip() or None,
    )
    db.refresh(doc)
    return _cv_out(doc)


@router.get("/cvs", response_model=list[CVOut])
def list_cvs(ctx: Candidate, db: DB) -> list[CVOut]:
    rows = db.scalars(
        select(CVDocument)
        .where(CVDocument.user_id == ctx.user_id)
        .order_by(CVDocument.created_at.desc(), CVDocument.id.desc())
    ).all()
    return _cv_outs(db, rows)


@router.get("/cvs/{cv_id}", response_model=CVDetailOut)
def read_cv(cv_id: int, ctx: Candidate, db: DB) -> CVDetailOut:
    doc = get_cv(db, ctx, cv_id)
    return CVDetailOut(**_cv_outs(db, [doc])[0].model_dump(), text=doc.text or "")


@router.patch("/cvs/{cv_id}", response_model=CVOut)
def rename_cv(cv_id: int, body: CVPatch, ctx: Candidate, db: DB) -> CVOut:
    doc = get_cv(db, ctx, cv_id)
    doc.label = (body.label or "").strip() or None
    db.flush()
    db.refresh(doc)
    return _cv_out(doc)


@router.delete("/cvs/{cv_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_cv(cv_id: int, ctx: Candidate, db: DB) -> Response:
    get_cv(db, ctx, cv_id)
    # Assessments and tailored versions go with it (FK cascade); chunks and vectors too.
    paths = db.scalars(
        delete(CVDocument)
        .where(CVDocument.id == cv_id, CVDocument.user_id == ctx.user_id)
        .returning(CVDocument.storage_path)
    ).all()
    enqueue_object_deletion(db, list(paths))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/cvs/{cv_id}/file")
def download_cv(
    cv_id: int, ctx: Candidate, db: DB, storage: Annotated[Storage, Depends(get_storage)]
) -> Response:
    doc = get_cv(db, ctx, cv_id)
    return _file_response(_read(storage, doc), doc.kind, doc.filename)


@router.post("/cvs/{cv_id}/retry", response_model=CVOut)
def retry_cv(cv_id: int, ctx: Candidate, db: DB) -> CVOut:
    doc = get_cv(db, ctx, cv_id)
    if doc.parse_status != "failed":
        raise conflict("Only CVs that failed to read can be retried.")
    doc.parse_status, doc.parse_error = "pending", ""
    enqueue(db, coach.PARSE, {"document_id": doc.id}, dedupe_key=coach.doc_key(doc.id))
    db.flush()
    db.refresh(doc)
    return _cv_out(doc)


# ============================================================================ assessments


def _queue_assessment(db: DB, a: Assessment) -> None:
    enqueue(db, coach.ASSESS, {"assessment_id": a.id}, dedupe_key=coach.assessment_key(a.id))


@router.post("/assessments", response_model=AssessmentOut, status_code=status.HTTP_202_ACCEPTED)
def create_assessment(body: AssessmentIn, ctx: Candidate, db: DB) -> AssessmentOut:
    doc = get_cv(db, ctx, body.cv_id)
    if doc.parse_status == "failed":
        raise conflict("We couldn't read this CV. Retry it or upload another one first.")
    limit = [quotas.coach_assessment_limit(str(ctx.user_id))]
    quotas.consume(limit)
    try:
        a = Assessment(
            user_id=ctx.user_id,
            cv_document_id=doc.id,
            job_title=body.job_title,
            jd_text=body.jd_text,
        )
        db.add(a)
        db.flush()
        _queue_assessment(db, a)
        db.commit()
    except Exception:
        quotas.refund(limit)
        raise
    db.refresh(a)
    return _a_out(a)


@router.get("/assessments", response_model=list[AssessmentOut])
def list_assessments(
    ctx: Candidate, db: DB, cv_id: Annotated[int | None, Query()] = None
) -> list[AssessmentOut]:
    where = [Assessment.user_id == ctx.user_id]
    if cv_id is not None:
        where.append(Assessment.cv_document_id == cv_id)
    rows = db.scalars(
        select(Assessment)
        .where(*where)
        .order_by(Assessment.created_at.desc(), Assessment.id.desc())
    ).all()
    return _a_outs(db, rows)


def _latest_tailored(db: DB, a: Assessment) -> TailoredCV | None:
    return db.scalar(
        select(TailoredCV)
        .where(TailoredCV.assessment_id == a.id, TailoredCV.user_id == a.user_id)
        .order_by(TailoredCV.id.desc())
        .limit(1)
    )


@router.get("/assessments/{assessment_id}", response_model=AssessmentDetailOut)
def read_assessment(assessment_id: int, ctx: Candidate, db: DB) -> AssessmentDetailOut:
    a = get_assessment(db, ctx, assessment_id)
    parent_fit = None
    if a.parent_id is not None:
        parent = db.scalar(
            select(Assessment).where(
                Assessment.id == a.parent_id, Assessment.user_id == ctx.user_id
            )
        )
        parent_fit = parent.fit_score if parent else None
    t = _latest_tailored(db, a)
    return AssessmentDetailOut(
        **_a_outs(db, [a])[0].model_dump(),
        jd_text=a.jd_text,
        criteria=a.criteria,
        coverage=a.coverage or [],
        keywords=a.keywords or {},
        quick=a.quick,
        review=a.review,
        parent_fit_score=parent_fit,
        tailored_id=t.id if t else None,
    )


@router.delete("/assessments/{assessment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_assessment(assessment_id: int, ctx: Candidate, db: DB) -> Response:
    a = get_assessment(db, ctx, assessment_id)
    db.delete(a)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/assessments/{assessment_id}/retry", response_model=AssessmentOut)
def retry_assessment(assessment_id: int, ctx: Candidate, db: DB) -> AssessmentOut:
    a = get_assessment(db, ctx, assessment_id)
    if a.status != "failed":
        raise conflict("Only failed assessments can be retried.")
    a.status, a.error = "pending", ""
    doc = db.get(CVDocument, a.cv_document_id)
    if doc is not None and doc.parse_status == "failed":
        doc.parse_status, doc.parse_error = "pending", ""
    _queue_assessment(db, a)
    db.flush()
    db.refresh(a)
    return _a_out(a)


# ============================================================================ tailoring


def _queue_tailor(db: DB, t: TailoredCV) -> None:
    enqueue(db, coach.TAILOR, {"tailored_id": t.id}, dedupe_key=coach.tailored_key(t.id))


@router.post(
    "/assessments/{assessment_id}/tailor",
    response_model=TailoredOut,
    status_code=status.HTTP_202_ACCEPTED,
)
def tailor_cv(assessment_id: int, ctx: Candidate, db: DB) -> TailoredOut:
    a = get_assessment(db, ctx, assessment_id)
    if a.status != "done":
        raise conflict("Wait for the assessment to finish before tailoring.")
    doc = get_cv(db, ctx, a.cv_document_id)
    existing = _latest_tailored(db, a)
    if existing is not None:
        if existing.status != "failed":
            raise conflict("This CV is already tailored for this job.")
        existing.status, existing.error, existing.edits = "pending", "", []
        _queue_tailor(db, existing)  # retrying a failed run is free
        db.flush()
        db.refresh(existing)
        return _t_out(existing, doc.kind)
    limit = [quotas.coach_tailoring_limit(str(ctx.user_id))]
    quotas.consume(limit)
    try:
        t = TailoredCV(user_id=ctx.user_id, assessment_id=a.id, source_document_id=doc.id)
        db.add(t)
        db.flush()
        _queue_tailor(db, t)
        db.commit()
    except Exception:
        quotas.refund(limit)
        raise
    db.refresh(t)
    return _t_out(t, doc.kind)


@router.get("/assessments/{assessment_id}/tailored", response_model=TailoredOut)
def read_assessment_tailored(assessment_id: int, ctx: Candidate, db: DB) -> TailoredOut:
    a = get_assessment(db, ctx, assessment_id)
    t = _latest_tailored(db, a)
    if t is None:
        raise not_found("This CV hasn't been tailored for this job yet.")
    return _t_out(t, get_cv(db, ctx, t.source_document_id).kind, db=db)


@router.get("/tailored/{tailored_id}", response_model=TailoredOut)
def read_tailored(tailored_id: int, ctx: Candidate, db: DB) -> TailoredOut:
    t = get_tailored(db, ctx, tailored_id)
    return _t_out(t, get_cv(db, ctx, t.source_document_id).kind, db=db)


@router.patch("/tailored/{tailored_id}/edits/{edit_id}", response_model=TailoredOut)
def decide_edit(
    tailored_id: int,
    edit_id: str,
    body: EditAction,
    ctx: Candidate,
    db: DB,
    storage: Annotated[Storage, Depends(get_storage)],
) -> TailoredOut:
    t = get_tailored(db, ctx, tailored_id)
    doc = get_cv(db, ctx, t.source_document_id)
    if t.status != "ready":
        raise conflict("The suggestions aren't ready yet.")
    edits = [dict(e) for e in t.edits]
    edit = next((e for e in edits if e["id"] == edit_id), None)
    if edit is None:
        raise not_found("Change not found")

    if body.action == "reject":
        edit["status"] = "rejected"
    elif body.action == "accept":
        if edit["status"] == "blocked":
            raise conflict(
                "This change can't be applied as written: "
                + " ".join(edit["problems"])
                + " Edit the text or reject it."
            )
        edit["status"] = "accepted"
    else:
        if body.action == "reset":
            new_text, ai = edit["proposed"], True
        else:
            new_text = spans.norm(body.text or "")
            if not new_text:
                raise HTTPException(
                    status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Write the new text first."
                )
            ai = False
        data = _read(storage, doc)
        unit = next((u for u in spans.units_for(data, doc.kind) if u.id == edit["span_id"]), None)
        if unit is None or not coach.same_unit(unit, edit):
            raise conflict("This part of your CV can no longer be found.")
        a = db.get(Assessment, t.assessment_id)
        state, found, fit = coach.check_edit(
            data,
            doc,
            unit,
            new_text,
            terms=coach.job_terms(a) if a else [],
            ai=ai,
            job=coach.job_text(a) if a else "",
        )
        if body.action == "edit" and state == "blocked":
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=" ".join(found))
        edit.update(
            text=new_text,
            problems=found,
            fit=fit,
            custom=body.action == "edit",
            status=("accepted" if body.action == "edit" else state),
        )
    t.edits = edits  # reassign so the JSONB change is saved
    db.flush()
    db.refresh(t)
    return _t_out(t, doc.kind)


# ---------------------------------------------------------------------------- preview

_CACHE: OrderedDict[str, bytes] = OrderedDict()
_CACHE_LOCK = threading.Lock()
_CACHE_MAX = 12


def _cached(key: str, build) -> bytes:
    with _CACHE_LOCK:
        if key in _CACHE:
            _CACHE.move_to_end(key)
            return _CACHE[key]
    value = build()
    with _CACHE_LOCK:
        _CACHE[key] = value
        while len(_CACHE) > _CACHE_MAX:
            _CACHE.popitem(last=False)
    return value


def _applied(t: TailoredCV, version: Version) -> list[dict[str, Any]]:
    return coach.accepted(t) if version == "tailored" else []


def _version_file(storage: Storage, doc: CVDocument, t: TailoredCV, version: Version) -> bytes:
    """The CV in its own format: the original, or with the accepted edits applied."""
    edits = _applied(t, version)
    sig = hashlib.sha256(
        json.dumps([doc.sha256, doc.kind, edits], sort_keys=True).encode()
    ).hexdigest()

    def build() -> bytes:
        data = _read(storage, doc)
        try:
            return coach.build_tailored(data, doc, edits)
        except ValueError as exc:
            raise conflict(f"A change could not be applied: {exc}") from exc

    return _cached(f"file:{sig}", build)


def _as_pdf(file: bytes, kind: str) -> bytes:
    if kind == "pdf":
        return file

    def build() -> bytes:
        try:
            return docx_to_pdf(file)
        except ConverterMissing as exc:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
        except (subprocess.SubprocessError, OSError) as exc:
            log.warning("DOCX to PDF conversion failed: %s", exc)
            raise HTTPException(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="We couldn't turn your Word CV into a PDF right now. Try again shortly.",
            ) from exc

    return _cached("pdf:" + hashlib.sha256(file).hexdigest(), build)


@router.get("/tailored/{tailored_id}/preview", response_model=PreviewOut)
def preview(
    tailored_id: int,
    ctx: Candidate,
    db: DB,
    storage: Annotated[Storage, Depends(get_storage)],
    version: Version = "tailored",
) -> PreviewOut:
    t = get_tailored(db, ctx, tailored_id)
    doc = get_cv(db, ctx, t.source_document_id)
    pdf = _as_pdf(_version_file(storage, doc, t, version), doc.kind)
    shown = [e for e in t.edits if version == "original" or e["status"] == "accepted"]
    highlights: list[Highlight] = []
    if doc.kind == "pdf":
        units = {u.id: u for u in spans.pdf_units(_version_file(storage, doc, t, "original"))}
        for e in shown:
            u = units.get(e["span_id"])
            if u is not None:
                highlights.append(
                    Highlight(
                        edit_id=e["id"], status=e["status"], page=u.page, rects=u.redact or [u.rect]
                    )
                )
    else:
        needles = {e["id"]: (e["original"] if version == "original" else e["text"]) for e in shown}
        found = spans.find_rects(pdf, needles)
        by_id = {e["id"]: e for e in shown}
        for eid, hits in found.items():
            highlights.append(
                Highlight(
                    edit_id=eid,
                    status=by_id[eid]["status"],
                    page=hits[0]["page"],
                    rects=[h["rect"] for h in hits if h["page"] == hits[0]["page"]],
                )
            )
    pages = [PreviewPage(n=i, width=w, height=h) for i, (w, h) in enumerate(spans.page_sizes(pdf))]
    return PreviewOut(version=version, pages=pages, highlights=highlights)


@router.get("/tailored/{tailored_id}/preview/{n}.png")
def preview_page(
    tailored_id: int,
    n: Annotated[int, Path(ge=0, le=spans.PDF_MAX_PAGES - 1)],
    ctx: Candidate,
    db: DB,
    storage: Annotated[Storage, Depends(get_storage)],
    version: Version = "tailored",
) -> Response:
    t = get_tailored(db, ctx, tailored_id)
    doc = get_cv(db, ctx, t.source_document_id)
    pdf = _as_pdf(_version_file(storage, doc, t, version), doc.kind)
    try:
        png = _cached(
            f"png:{hashlib.sha256(pdf).hexdigest()}:{n}", lambda: spans.render_page(pdf, n)
        )
    except IndexError as exc:
        raise not_found("Page not found") from exc
    return Response(png, media_type="image/png", headers={"Cache-Control": "private, no-store"})


# ---------------------------------------------------------------------------- export


def _file_response(data: bytes, kind: str, filename: str) -> Response:
    safe = "".join(ch for ch in filename if ch.isalnum() or ch in " ._-()").strip() or "cv"
    return Response(
        data,
        media_type=MIME_BY_KIND[kind],
        headers={
            "Content-Disposition": f'attachment; filename="{safe}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


def _stem(doc: CVDocument) -> str:
    return doc.filename.rsplit(".", 1)[0] or "cv"


@router.get("/tailored/{tailored_id}/export")
def export(
    tailored_id: int,
    ctx: Candidate,
    db: DB,
    storage: Annotated[Storage, Depends(get_storage)],
    format: Literal["pdf", "docx"] = "pdf",  # noqa: A002 - public query parameter name
) -> Response:
    """The tailored CV with only the accepted changes; preview highlights are never in it."""
    t = get_tailored(db, ctx, tailored_id)
    doc = get_cv(db, ctx, t.source_document_id)
    if t.status != "ready":
        raise conflict("The suggestions aren't ready yet.")
    if format == "docx" and doc.kind != "docx":
        raise conflict("A PDF CV can only be exported as PDF.")
    file = _version_file(storage, doc, t, "tailored")
    out = file if format == doc.kind else _as_pdf(file, doc.kind)
    return _file_response(out, format, f"{_stem(doc)} (tailored).{format}")


@router.post(
    "/tailored/{tailored_id}/reassess",
    response_model=AssessmentOut,
    status_code=status.HTTP_202_ACCEPTED,
)
def reassess(
    tailored_id: int,
    ctx: Candidate,
    db: DB,
    storage: Annotated[Storage, Depends(get_storage)],
) -> AssessmentOut:
    """Save the tailored CV as a new version and assess it against the same job, reusing the
    job's requirements, so the change in fit is like for like."""
    t = get_tailored(db, ctx, tailored_id)
    doc = get_cv(db, ctx, t.source_document_id)
    parent = get_assessment(db, ctx, t.assessment_id)
    if t.status != "ready" or not coach.accepted(t):
        raise conflict("Accept at least one change before re-assessing.")
    file = _version_file(storage, doc, t, "tailored")
    limit = [quotas.coach_assessment_limit(str(ctx.user_id))]
    quotas.consume(limit)
    try:
        new_doc = _store_cv(
            db,
            storage,
            ctx,
            data=file,
            kind=doc.kind,
            filename=f"{_stem(doc)} (tailored).{doc.kind}",
            label=f"{doc.label or _stem(doc)} – tailored for {parent.job_title}"[:120],
            derived_from_id=doc.id,
        )
        a = Assessment(
            user_id=ctx.user_id,
            cv_document_id=new_doc.id,
            parent_id=parent.id,
            job_title=parent.job_title,
            jd_text=parent.jd_text,
            criteria=parent.criteria,
            requirements=parent.requirements,
        )
        db.add(a)
        db.flush()
        _queue_assessment(db, a)
        db.commit()
    except Exception:
        quotas.refund(limit)
        raise
    db.refresh(a)
    return _a_out(a)


# ============================================================================ account


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    ctx: Candidate,
    db: DB,
    admin: Annotated[AuthAdmin, Depends(get_auth_admin)],
) -> Response:
    """Hard-delete the job seeker: CVs, vectors, assessments, tailored versions, cached AI
    answers, usage, counters, profile and the sign-in itself. Files are removed by the
    worker, so a Storage hiccup can't leave the account half-deleted."""
    uid = ctx.user_id
    paths = db.scalars(
        delete(CVDocument).where(CVDocument.user_id == uid).returning(CVDocument.storage_path)
    ).all()
    db.execute(delete(AICache).where(AICache.owner == coach.owner_key(uid)))
    db.execute(delete(UsageRecord).where(UsageRecord.user_id == uid))
    db.execute(
        delete(QuotaCounter).where(QuotaCounter.scope == "user", QuotaCounter.key == str(uid))
    )
    db.execute(delete(Profile).where(Profile.user_id == uid))
    enqueue_object_deletion(db, list(paths))
    db.flush()
    try:
        admin.delete_user(uid)  # before commit: if it fails, nothing is deleted
    except Exception as exc:
        log.warning("could not delete auth user: %s", exc)
        db.rollback()
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="We couldn't delete your account right now. Nothing was removed; try again.",
        ) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
