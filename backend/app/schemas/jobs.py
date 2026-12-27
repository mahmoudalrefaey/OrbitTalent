from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

from app.schemas.base import Out

JobStatus = Literal["draft", "ready", "archived"]

MAX_ITEMS = 50
MAX_ITEM_LEN = 120
MAX_WEIGHT_KEY_LEN = 40


def clean_list(items: list[str]) -> list[str]:
    """Trim, drop empties, de-duplicate case-insensitively (first spelling wins), cap length."""
    seen: set[str] = set()
    out: list[str] = []
    for raw in items:
        item = " ".join(str(raw).split())[:MAX_ITEM_LEN]
        key = item.casefold()
        if item and key not in seen:
            seen.add(key)
            out.append(item)
    return out[:MAX_ITEMS]


CleanList = Annotated[list[str], Field(max_length=200), AfterValidator(clean_list)]
Weight = Annotated[float, Field(ge=0, le=1)]

DEFAULT_WEIGHTS: dict[str, float] = {
    "required_skills": 0.5,
    "preferred_skills": 0.2,
    "min_years": 0.15,
    "must_haves": 0.15,
}


class CriteriaIn(BaseModel):
    model_config = ConfigDict(extra="ignore")

    required_skills: CleanList = []
    preferred_skills: CleanList = []
    min_years: int = Field(0, ge=0, le=50)
    must_haves: CleanList = []
    weights: dict[str, Weight] = Field(default_factory=lambda: dict(DEFAULT_WEIGHTS))
    geo_allow: CleanList = []
    geo_block: CleanList = []
    min_degree: str | None = Field(None, max_length=40)
    preferred_universities: CleanList = []
    min_experience: int | None = Field(None, ge=0, le=50)
    max_experience: int | None = Field(None, ge=0, le=50)
    ranking_weights: dict[str, Weight] = {}

    @model_validator(mode="after")
    def _check(self) -> "CriteriaIn":
        if (
            self.min_experience is not None
            and self.max_experience is not None
            and self.min_experience > self.max_experience
        ):
            raise ValueError("min_experience can't be more than max_experience")
        if len(self.weights) > 20 or len(self.ranking_weights) > 20:
            raise ValueError("too many weights")
        if any(len(k) > MAX_WEIGHT_KEY_LEN for k in [*self.weights, *self.ranking_weights]):
            raise ValueError(f"weight names can be at most {MAX_WEIGHT_KEY_LEN} characters")
        if self.min_degree is not None:
            self.min_degree = self.min_degree.strip() or None
        return self


class CriteriaOut(CriteriaIn):
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)

    id: int
    job_id: int


class CriteriaProposal(CriteriaIn):
    """Extraction result. Not saved until HR reviews it and PUTs it back."""

    model: str


class JobCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    jd_text: str = Field(min_length=1, max_length=50_000)


class JobUpdate(BaseModel):
    title: str | None = Field(None, min_length=1, max_length=200)
    jd_text: str | None = Field(None, min_length=1, max_length=50_000)
    status: JobStatus | None = None


class ExtractIn(BaseModel):
    jd_text: str | None = Field(None, min_length=1, max_length=50_000)


class JobOut(Out):
    id: int
    title: str
    jd_text: str
    status: JobStatus
    created_at: datetime
    updated_at: datetime
    candidate_count: int = 0


class JobDetailOut(JobOut):
    criteria: CriteriaOut | None
