from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.schemas.base import Out
from app.schemas.candidates import CandidateOut, CandidateStage, RequirementCoverage
from app.schemas.jobs import MAX_ITEM_LEN, JobStatus

FilterItem = Annotated[str, Field(max_length=MAX_ITEM_LEN)]


class SearchRequest(BaseModel):
    query: str | None = Field(None, max_length=200)
    job_id: int | None = None
    skills: list[FilterItem] = Field(default_factory=list, max_length=20)
    country: str | None = Field(None, max_length=80)
    city: str | None = Field(None, max_length=80)
    min_experience: float | None = Field(None, ge=0, le=60)
    max_experience: float | None = Field(None, ge=0, le=60)
    education: str | None = Field(None, max_length=80)
    min_score: float | None = Field(None, ge=0, le=100)
    max_score: float | None = Field(None, ge=0, le=100)
    stage: CandidateStage | None = None
    applied_after: datetime | None = None
    applied_before: datetime | None = None
    max_salary: float | None = Field(None, ge=0)
    languages: list[FilterItem] = Field(default_factory=list, max_length=20)
    limit: int = Field(20, ge=1, le=100)
    offset: int = Field(0, ge=0, le=10_000)


class SearchHit(CandidateOut):
    relevance: float | None = None  # fused rank score (only with a query)
    snippet: str | None = None  # best-matching CV excerpt


class SearchResult(Out):
    total: int
    results: list[SearchHit]
    # semantic = embeddings + full text; keyword = full text only (AI unavailable or busy)
    mode: Literal["semantic", "keyword", "filters"]


class CompareItem(CandidateOut):
    coverage: list[RequirementCoverage] = []


class SkillGap(Out):
    keyword: str
    required: bool = False
    count: int
    pct: float
    example_candidate_ids: list[int]


class FunnelStage(Out):
    stage: str
    count: int
    conversion_from_prev: float | None


class KeywordCount(Out):
    keyword: str
    count: int


class Analytics(Out):
    job_id: int
    total: int
    scored: int
    pending: int
    filtered_out: int
    failed: int
    avg_overall_score: float | None
    avg_ats_score: float | None
    avg_job_match_pct: float | None
    stage_counts: dict[str, int]
    top_missing_keywords: list[KeywordCount]
    skill_gaps: list[SkillGap]
    funnel: list[FunnelStage]
    score_distribution: dict[str, int]
    by_country: dict[str, int]
    by_city: dict[str, int]
    rejection_reasons: dict[str, int]
    tier_distribution: dict[str, int]
    cache_hit_rate: float
    est_total_cost_usd: float


class JobSummary(Out):
    id: int
    title: str
    status: JobStatus
    total_candidates: int
    hired: int
    rejected: int
    avg_overall_score: float | None


class Overview(Out):
    total_jobs: int
    active_jobs: int
    total_candidates: int
    total_hired: int
    total_rejected: int
    avg_overall_score: float | None
    top_missing_skills: list[SkillGap]
    by_country: dict[str, int]
    jobs: list[JobSummary]
