"""HR candidate processing: the queue handlers for an uploaded CV."""

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Candidate, CVDocument
from app.services import quotas
from app.services.documents import parse_document
from app.services.queue import enqueue, enqueue_many
from app.services.scoring import score_candidate
from app.services.worker_deps import WorkerDeps

PROCESS = "process_candidate"
DELETE_OBJECTS = "delete_objects"

GENERIC_FAILURE = "We couldn't process this CV after several tries. Use Retry to try again."


def queue_key(candidate_id: int) -> str:
    return f"candidate:{candidate_id}"


def enqueue_processing(db: Session, candidate_ids: list[int]) -> None:
    enqueue_many(db, PROCESS, [({"candidate_id": cid}, queue_key(cid)) for cid in candidate_ids])


def enqueue_object_deletion(db: Session, paths: list[str]) -> None:
    if paths:
        enqueue(db, DELETE_OBJECTS, {"paths": paths}, max_attempts=10)


def process_candidate(db: Session, payload: dict[str, Any], deps: WorkerDeps) -> None:
    cand = db.scalar(
        select(Candidate).where(Candidate.id == payload["candidate_id"]).with_for_update()
    )
    if cand is None:  # deleted while queued
        return
    doc = db.get(CVDocument, cand.document_id)
    if doc is None:
        return
    if doc.parse_status != "parsed":
        parse_document(
            db,
            doc,
            storage=deps.storage,
            llm=deps.llm,
            ai_limits=quotas.workspace_ai_limits(cand.workspace_id),
        )
        cand.pipeline_step = "parsed"
        db.commit()  # checkpoint: a retry won't parse again
        cand = db.get(Candidate, payload["candidate_id"])
        if cand is None:
            return
    cand.error = ""
    score_candidate(db, cand, deps)


def fail_candidate(db: Session, payload: dict[str, Any], message: str) -> None:
    cand = db.get(Candidate, payload.get("candidate_id"))
    if cand is None:
        return
    cand.score_status = "failed"
    cand.error = message
    doc = db.get(CVDocument, cand.document_id)
    if doc is not None and doc.parse_status != "parsed":
        doc.parse_status = "failed"
        doc.parse_error = message


def delete_objects(db: Session, payload: dict[str, Any], deps: WorkerDeps) -> None:
    deps.storage.delete(list(payload.get("paths", [])))
