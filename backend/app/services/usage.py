from uuid import UUID

from sqlalchemy.orm import Session

from app.models import UsageRecord
from app.services.ai.gemini import AIResult


def record(
    db: Session,
    *,
    purpose: str,
    result: AIResult,
    workspace_id: int | None = None,
    user_id: UUID | None = None,
) -> None:
    db.add(
        UsageRecord(
            workspace_id=workspace_id,
            user_id=user_id,
            purpose=purpose,
            model=result.model,
            input_tokens=result.input_tokens,
            output_tokens=result.output_tokens,
            thinking_tokens=result.thinking_tokens,
        )
    )
