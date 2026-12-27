from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

ParseStatus = Literal["pending", "parsed", "failed"]
AssessmentStatus = Literal["pending", "processing", "done", "failed"]
TailorStatus = Literal["pending", "processing", "ready", "failed"]
EditStatus = Literal["proposed", "accepted", "rejected", "blocked"]


class CVOut(BaseModel):
    id: int
    filename: str
    label: str | None
    kind: str
    size_bytes: int
    parse_status: ParseStatus
    parse_error: str
    page_count: int | None
    derived_from_id: int | None
    created_at: datetime


class CVDetailOut(CVOut):
    text: str


class CVPatch(BaseModel):
    label: str | None = Field(None, max_length=120)


class AssessmentIn(BaseModel):
    cv_id: int
    job_title: str = Field(min_length=2, max_length=200)
    jd_text: str = Field(min_length=80, max_length=30_000)

    @field_validator("job_title", "jd_text")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip()


class AssessmentOut(BaseModel):
    id: int
    cv_document_id: int
    parent_id: int | None
    job_title: str
    status: AssessmentStatus
    error: str
    match_pct: float | None
    fit_score: float | None
    created_at: datetime
    completed_at: datetime | None


class AssessmentDetailOut(AssessmentOut):
    jd_text: str
    criteria: dict[str, Any] | None
    coverage: list[dict[str, Any]]
    keywords: dict[str, Any]
    quick: dict[str, Any] | None
    review: dict[str, Any] | None
    # For a re-assessment of a tailored CV: the original's fit, to show the change.
    parent_fit_score: float | None = None
    tailored_id: int | None = None


class EditOut(BaseModel):
    id: str
    span_id: str
    page: int
    original: str
    proposed: str
    text: str
    reason: str
    requirement: str
    status: EditStatus
    problems: list[str]
    custom: bool


class TailoredOut(BaseModel):
    id: int
    assessment_id: int
    source_document_id: int
    kind: str
    status: TailorStatus
    error: str
    edits: list[EditOut]
    created_at: datetime


class EditAction(BaseModel):
    action: Literal["accept", "reject", "edit", "reset"]
    text: str | None = Field(None, max_length=2000)


class Highlight(BaseModel):
    edit_id: str
    status: EditStatus
    page: int
    rects: list[list[float]]


class PreviewPage(BaseModel):
    n: int
    width: float
    height: float


class PreviewOut(BaseModel):
    version: Literal["original", "tailored"]
    pages: list[PreviewPage]
    highlights: list[Highlight]


class UsageOut(BaseModel):
    assessments_used: int
    assessments_limit: int
    tailorings_used: int
    tailorings_limit: int
    period: str
