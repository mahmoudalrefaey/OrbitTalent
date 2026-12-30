"""Endpoints called by Supabase, not by browsers."""

import time
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, status

from app.core.config import get_settings
from app.core.errors import not_found
from app.services import worker
from app.services.ai.gemini import LLM, get_llm
from app.services.mail import Mailer, get_mailer
from app.services.storage import Storage, get_storage
from app.services.worker_deps import WorkerDeps

router = APIRouter(prefix="/internal", include_in_schema=False)


@router.post("/worker")
def wake_worker(
    storage: Annotated[Storage, Depends(get_storage)],
    llm: Annotated[LLM, Depends(get_llm)],
    mailer: Annotated[Mailer, Depends(get_mailer)],
    x_ot_timestamp: Annotated[str | None, Header()] = None,
    x_ot_signature: Annotated[str | None, Header()] = None,
) -> dict[str, int]:
    """Wake-up ping from pg_net (on enqueue) or pg_cron (every minute). The request carries
    no work: the worker claims due jobs from the queue itself."""
    s = get_settings()
    secret = s.worker_secret.get_secret_value()
    if not secret:
        raise not_found()
    if not worker.verify_wake(secret, x_ot_timestamp, x_ot_signature, time.time()):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Bad signature")
    processed, more = worker.drain(
        WorkerDeps(storage=storage, llm=llm, mailer=mailer), budget_s=s.worker_time_budget_s
    )
    if more:
        worker.request_wake()
    return {"processed": processed}
