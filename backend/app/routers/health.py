from fastapi import APIRouter

from app.core.config import get_settings

router = APIRouter(tags=["health"])


@router.get("/health")
def health() -> dict[str, str | bool]:
    s = get_settings()
    # llm_enabled lets the UI explain that AI features are off (no key configured).
    return {
        "status": "ok",
        "environment": s.environment,
        "llm_enabled": bool(s.gemini_api_key.get_secret_value()),
    }
