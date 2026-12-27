from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict


class Out(BaseModel):
    """Base for response bodies. The API always sends every field, so fields with defaults
    are marked required in the OpenAPI contract and in the generated frontend types."""

    model_config = ConfigDict(json_schema_serialization_defaults_required=True)


class WaitingOut(Out):
    """Set while background work is waiting to try again: `ai_busy` (the AI service was
    unavailable), `quota` (an AI allowance is used up) or `retrying` (another passing
    problem). `attempt` is how many tries were used, out of `max_attempts`."""

    reason: Literal["ai_busy", "quota", "retrying"]
    retry_at: datetime
    attempt: int
    max_attempts: int
