from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.base import Out
from app.schemas.candidates import CandidateOut, CandidateStage, RejectionReason


class StageChange(BaseModel):
    stage: CandidateStage
    reason: str = Field("", max_length=500)
    rejection_reason: RejectionReason | None = None


class StageEventOut(Out):
    id: int
    from_stage: CandidateStage | None
    to_stage: CandidateStage
    reason: str
    rejection_reason: RejectionReason | None
    by_user_id: UUID | None
    rule_id: int | None
    at: datetime


class CandidatePatch(BaseModel):
    """Profile corrections HR may make. Scores are never editable."""

    country: str | None = Field(None, max_length=80)
    city: str | None = Field(None, max_length=80)
    experience_years: float | None = Field(None, ge=0, le=60)
    education: str | None = Field(None, max_length=200)
    expected_salary: float | None = Field(None, ge=0)
    languages: list[Annotated[str, Field(max_length=60)]] | None = Field(None, max_length=20)
    certifications: list[Annotated[str, Field(max_length=120)]] | None = Field(None, max_length=20)


class BulkAction(BaseModel):
    candidate_ids: list[int] = Field(min_length=1, max_length=200)
    action: Literal["move_stage", "reject", "shortlist", "export"]
    stage: CandidateStage | None = None
    rejection_reason: RejectionReason | None = None
    reason: str = Field("", max_length=500)

    @model_validator(mode="after")
    def _stage_for_move(self) -> "BulkAction":
        if self.action == "move_stage" and self.stage is None:
            raise ValueError("stage is required for move_stage")
        return self


class BulkResult(Out):
    action: str
    updated: int = 0
    skipped: list[int] = []
    candidates: list[CandidateOut] | None = None


# --- Automation rules -------------------------------------------------------------------

NUMERIC_FIELDS = {
    "overall_score",
    "ats_score",
    "job_match_pct",
    "experience_years",
    "expected_salary",
    "tier_reached",
}
TEXT_FIELDS = {"country", "city", "education", "score_status", "stage"}
MAX_VALUE_LEN = 120
OPS = {"lt", "lte", "gt", "gte", "eq", "ne", "in", "nin", "missing_count_gte"}


class Condition(BaseModel):
    field: str = Field(max_length=40)
    op: str
    value: Any

    @model_validator(mode="after")
    def _check(self) -> "Condition":
        if self.op not in OPS:
            raise ValueError(f"unknown operator {self.op!r}")
        if self.op == "missing_count_gte":
            if not isinstance(self.value, int | float) or self.value < 0:
                raise ValueError("missing_count_gte needs a number")
            return self
        if self.field not in NUMERIC_FIELDS | TEXT_FIELDS:
            raise ValueError(f"unknown field {self.field!r}")
        if self.op in ("in", "nin"):
            if not isinstance(self.value, list) or len(self.value) > 50:
                raise ValueError(f"{self.op} needs a list (at most 50 values)")
            if any(len(str(v)) > MAX_VALUE_LEN for v in self.value):
                raise ValueError(f"each {self.op} value can be at most {MAX_VALUE_LEN} characters")
        elif self.field in NUMERIC_FIELDS:
            try:
                self.value = float(self.value)
            except (TypeError, ValueError):
                raise ValueError(f"{self.field} needs a number") from None
        elif self.op not in ("eq", "ne"):
            raise ValueError(f"{self.field} can only be compared with eq, ne, in or nin")
        else:
            self.value = str(self.value)[:MAX_VALUE_LEN]
        return self


class Action(BaseModel):
    type: Literal["reject", "move", "shortlist"]
    reason: RejectionReason | None = None
    stage: CandidateStage | None = None

    @model_validator(mode="after")
    def _check(self) -> "Action":
        if self.type == "move" and self.stage is None:
            raise ValueError("move needs a stage")
        if self.type == "reject" and self.reason is None:
            self.reason = "recruiter_decision"
        return self


class RuleIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    job_id: int | None = None
    trigger_json: list[Condition] = Field(min_length=1, max_length=10)
    action_json: Action
    enabled: bool = True
    priority: int = Field(0, ge=-1000, le=1000)

    @field_validator("name")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("name is required")
        return v


class RuleOut(Out):
    id: int
    name: str
    job_id: int | None
    trigger_json: list[dict[str, Any]]
    action_json: dict[str, Any]
    enabled: bool
    priority: int


class ApplyRules(BaseModel):
    job_id: int
    rule_ids: list[int] | None = Field(None, max_length=100)


class ApplyResult(Out):
    applied: int
    matched_candidate_ids: list[int]
