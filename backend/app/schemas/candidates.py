from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel

CandidateStage = Literal[
    "new",
    "ai_screened",
    "qualified",
    "shortlisted",
    "assessment_pending",
    "assessment_passed",
    "interview_scheduled",
    "interview_passed",
    "final_review",
    "offer_sent",
    "hired",
    "rejected",
    "withdrawn",
]
ScoreStatus = Literal["pending", "processing", "scored", "failed", "filtered_out"]


class CandidateOut(BaseModel):
    """Matches the frontend's Candidate type. Score and profile fields stay empty until the
    scoring cascade (Phase 4) fills them."""

    id: int
    job_id: int
    filename: str
    stage: CandidateStage
    rejection_reason: str | None
    score_status: ScoreStatus
    error: str
    created_at: datetime
    applied_at: datetime | None
    ats_score: float | None = None
    job_match_pct: float | None = None
    overall_score: float | None = None
    ats_issues: list[str] = []
    matched_keywords: list[str] = []
    missing_keywords: list[str] = []
    reasoning: str = ""
    assigned_recruiter_id: int | None = None
    country: str | None = None
    city: str | None = None
    experience_years: float | None = None
    education: str | None = None
    certifications: list[str] = []
    languages: list[str] = []
    expected_salary: float | None = None
    tier_reached: int = 0
    cache_hit: bool = False
    est_cost_usd: float = 0.0


class RequirementCoverage(BaseModel):
    requirement: str
    kind: str
    coverage: float  # 0-1
    evidence: str
    section: str
    stated: bool  # the CV states it literally (vs. a semantic match)


class CandidateDetailOut(CandidateOut):
    parsed_text: str
    coverage: list[RequirementCoverage] = []
    evaluation: dict[str, Any] | None = None  # T3: verdicts, strengths, concerns


class RejectedFile(BaseModel):
    filename: str
    reason: str


class UploadResult(BaseModel):
    created: list[CandidateOut]
    rejected: list[RejectedFile]
