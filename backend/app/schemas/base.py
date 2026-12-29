from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from app.core.security import DETAIL_MAX, tidy

# A name, role or company as someone typed it: one tidy line.
OptionalDetail = Annotated[str, AfterValidator(tidy), Field(max_length=DETAIL_MAX)]
Detail = Annotated[OptionalDetail, StringConstraints(min_length=1)]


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
