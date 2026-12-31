from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.base import Out, WaitingOut
from app.schemas.candidates import RequirementCoverage, VerdictOut
from app.schemas.cv_maker import MadeWith

ParseStatus = Literal["pending", "parsed", "failed"]
AssessmentStatus = Literal["pending", "processing", "done", "failed"]
TailorStatus = Literal["pending", "processing", "ready", "failed"]
EditStatus = Literal["proposed", "accepted", "rejected", "blocked"]
DocKind = Literal["pdf", "docx"]


class CVOut(Out):
    id: int
    filename: str
    label: str | None
    kind: DocKind
    size_bytes: int
    parse_status: ParseStatus
    parse_error: str
    page_count: int | None
    derived_from_id: int | None
    # The choices behind a CV made here from the profile.
    made: MadeWith = None
    created_at: datetime
    waiting: WaitingOut | None = None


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


class AssessmentOut(Out):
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
    waiting: WaitingOut | None = None


class AssessmentCriteria(Out):
    """What was read from the pasted job description."""

    model_config = ConfigDict(extra="ignore")

    required_skills: list[str] = []
    preferred_skills: list[str] = []
    min_years: int = 0
    must_haves: list[str] = []


class KeywordsOut(Out):
    matched: list[str] = []
    missing: list[str] = []
    required_missing: list[str] = []


class QuickOut(Out):
    score: float
    ats_score: float
    ats_issues: list[str] = []
    model: str | None = None


class GapOut(Out):
    requirement: str
    severity: Literal["missing", "weak"]
    advice: str


class RecommendationOut(Out):
    priority: Literal["high", "medium", "low"]
    title: str
    detail: str
    requirement: str = ""


class ReviewOut(Out):
    score: float
    summary: str
    verdicts: list[VerdictOut] = []
    strengths: list[str] = []
    gaps: list[GapOut] = []
    recommendations: list[RecommendationOut] = []
    model: str | None = None


class AssessmentDetailOut(AssessmentOut):
    jd_text: str
    criteria: AssessmentCriteria | None
    coverage: list[RequirementCoverage]
    keywords: KeywordsOut
    quick: QuickOut | None
    review: ReviewOut | None
    # For a re-assessment of a tailored CV: the original's fit, to show the change.
    parent_fit_score: float | None = None
    tailored_id: int | None = None


class EditOut(Out):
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
    # The confirmed profile facts it uses, by name.
    from_profile: list[str] = []


class TailoredOut(Out):
    id: int
    assessment_id: int
    source_document_id: int
    kind: DocKind
    status: TailorStatus
    error: str
    edits: list[EditOut]
    created_at: datetime
    waiting: WaitingOut | None = None


class EditAction(BaseModel):
    action: Literal["accept", "reject", "edit", "reset"]
    text: str | None = Field(None, max_length=2000)


class Highlight(Out):
    edit_id: str
    status: EditStatus
    page: int
    rects: list[list[float]]


class PreviewPage(Out):
    n: int
    width: float
    height: float


class PreviewOut(Out):
    version: Literal["original", "tailored"]
    pages: list[PreviewPage]
    highlights: list[Highlight]


class UsageOut(Out):
    assessments_used: int
    assessments_limit: int
    tailorings_used: int
    tailorings_limit: int
    improvements_used: int
    improvements_limit: int
    period: str
