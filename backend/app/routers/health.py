from fastapi import APIRouter, HTTPException, status
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import get_settings
from app.core.db import get_engine

router = APIRouter(tags=["health"])


@router.get("/health")
def health() -> dict[str, str | bool]:
    """Liveness: the process is up. Doesn't touch the database."""
    s = get_settings()
    # llm_enabled lets the UI explain that AI features are off (no key configured).
    return {
        "status": "ok",
        "environment": s.environment,
        "llm_enabled": bool(s.gemini_api_key.get_secret_value()),
    }


@router.get("/health/ready")
def ready() -> dict[str, str]:
    """Readiness: the database answers (audit PERF-12)."""
    try:
        with get_engine().connect() as conn:
            conn.execute(text("select 1"))
    except SQLAlchemyError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Database unavailable.") from exc
    return {"status": "ready"}
