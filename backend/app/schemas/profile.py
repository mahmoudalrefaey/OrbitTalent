"""A job seeker's private profile. The same shapes are saved, returned and suggested."""

import re
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field, model_validator

from app.core.security import CONSENT_VERSION, tidy
from app.schemas.base import Out, WaitingOut
from app.schemas.jobs import CleanList

MAX_ITEMS = 40


def _lines(text: str) -> str:
    """Several lines, without trailing spaces, long gaps or characters Postgres can't store."""
    lines = [ln.rstrip() for ln in text.replace("\0", "").replace("\r", "\n").split("\n")]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def _web_address(url: str) -> str:
    url = tidy(url)
    if not re.match(r"[a-z][a-z0-9+.\-]*:", url, re.I):
        url = f"https://{url}"
    if not re.fullmatch(r"https?://[^\s/.]+\.[^\s]+", url, re.I):
        raise ValueError("Enter a web address, such as https://github.com/you.")
    return url


Line = Annotated[str, AfterValidator(tidy), Field(max_length=200)]
When = Annotated[str, AfterValidator(tidy), Field(max_length=40)]
Paragraphs = Annotated[str, AfterValidator(_lines), Field(max_length=3000)]
WebAddress = Annotated[str, Field(min_length=1, max_length=300), AfterValidator(_web_address)]


class About(Out):
    headline: Line = ""
    city: Line = ""
    country: Line = ""
    phone: Annotated[str, AfterValidator(tidy), Field(max_length=40)] = ""
    links: Annotated[list[WebAddress], Field(max_length=8)] = []
    summary: Annotated[str, AfterValidator(_lines), Field(max_length=2000)] = ""


class Item(Out):
    """Set by the server; send it back to keep the same item."""

    id: Annotated[str, Field(max_length=40)] = ""


class Work(Item):
    title: Line = ""
    company: Line = ""
    start: When = ""
    end: When = ""
    details: Paragraphs = ""

    @model_validator(mode="after")
    def _named(self) -> "Work":
        if not (self.title or self.company):
            raise ValueError("Add a job title or a company.")
        return self


class Education(Item):
    degree: Line = ""
    school: Line = ""
    start: When = ""
    end: When = ""
    details: Paragraphs = ""

    @model_validator(mode="after")
    def _named(self) -> "Education":
        if not (self.degree or self.school):
            raise ValueError("Add a degree or a school.")
        return self


class Project(Item):
    name: Line = ""
    link: Annotated[str, Field(max_length=300)] = ""
    details: Paragraphs = ""

    @model_validator(mode="after")
    def _named(self) -> "Project":
        if not self.name:
            raise ValueError("Give the project a name.")
        self.link = _web_address(self.link) if self.link.strip() else ""
        return self


class Skills(Out):
    skills: CleanList = []
    languages: CleanList = []
    certificates: CleanList = []


class Wishes(Out):
    """Only for the person: never sent to the AI and never shown to anyone."""

    roles: CleanList = []
    places: CleanList = []
    ways: Annotated[list[Literal["remote", "hybrid", "onsite"]], Field(max_length=3)] = []
    relocate: Literal["", "yes", "no"] = ""
    start: Line = ""
    salary: Annotated[int, Field(ge=0, le=1_000_000_000)] | None = None
    currency: Annotated[str, Field(pattern=r"^([A-Z]{3})?$")] = ""
    per: Literal["month", "year"] = "month"
    visa: Annotated[str, AfterValidator(_lines), Field(max_length=500)] = ""


class Facts(Out):
    """The parts a CV can fill."""

    about: About = About()
    work: Annotated[list[Work], Field(max_length=MAX_ITEMS)] = []
    education: Annotated[list[Education], Field(max_length=MAX_ITEMS)] = []
    skills: Skills = Skills()
    projects: Annotated[list[Project], Field(max_length=MAX_ITEMS)] = []


class ProfilePatch(Facts):
    """Send only the sections to change; each one replaces what was there."""

    wishes: Wishes = Wishes()


class SuggestedWork(Work):
    already: bool = False


class SuggestedEducation(Education):
    already: bool = False


class SuggestedProject(Project):
    already: bool = False


class Suggested(Facts):
    """What a CV could add. `already` marks an item that is in the profile."""

    work: list[SuggestedWork] = []  # type: ignore[assignment]
    education: list[SuggestedEducation] = []  # type: ignore[assignment]
    projects: list[SuggestedProject] = []  # type: ignore[assignment]


class FillIn(BaseModel):
    cv_id: int
    # The date of the privacy notice shown next to the button.
    cv_consent: str = Field(pattern=f"^{CONSENT_VERSION}$")


class FillOut(Out):
    cv_id: int
    status: Literal["pending", "processing", "ready", "failed"]
    error: str
    suggested: Suggested | None
    waiting: WaitingOut | None


class CandidateProfileOut(Facts):
    wishes: Wishes
    fill: FillOut | None
