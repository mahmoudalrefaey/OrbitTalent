"""A job seeker's private profile. The same shapes are saved, returned and suggested."""

import re
from datetime import date
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, Field, model_validator

from app.core.dates import is_now, to_month
from app.core.security import CONSENT_VERSION, tidy
from app.core.social import is_code, is_social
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
# A month ("2022-01"), a year, or the person's own words when we can't read them as either.
When = Annotated[str, AfterValidator(lambda s: to_month(s) or tidy(s)), Field(max_length=40)]
Phone = Annotated[str, AfterValidator(tidy), Field(max_length=40)]
Paragraphs = Annotated[str, AfterValidator(_lines), Field(max_length=3000)]
WebAddress = Annotated[str, Field(min_length=1, max_length=300), AfterValidator(_web_address)]


def _optional_address(url: str) -> str:
    return _web_address(url) if url.strip() else ""


OptionalAddress = Annotated[str, Field(max_length=300), AfterValidator(_optional_address)]


def _adult(value: str) -> str:
    if not value:
        return ""
    try:
        born = date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError("Choose a real birth date.") from exc
    today = date.today()
    age = today.year - born.year - ((today.month, today.day) < (born.month, born.day))
    if age < 18:
        raise ValueError("Orbit Talent is for people aged 18 or older.")
    if age > 110:
        raise ValueError("Check the year of your birth date.")
    return born.isoformat()


BirthDate = Annotated[str, AfterValidator(_adult)]
Military = Literal["", "completed", "exempted", "postponed", "serving", "not_applicable"]
# "prefer_not" only means we don't ask again: nobody is ever shown it.
Marital = Literal["", "single", "married", "divorced", "widowed", "prefer_not"]
JobType = Literal["full_time", "part_time", "freelance", "internship", "shifts", "volunteering"]


class About(Out):
    headline: Line = ""
    city: Line = ""
    country: Line = ""
    phone: Phone = ""
    phone2: Phone = ""
    # Repositories belong under projects. Profiles saved before this rule may still have some, so
    # they're left out instead of refused; the website explains it before anything is sent.
    portfolio: Annotated[OptionalAddress, AfterValidator(lambda u: "" if is_code(u) else u)] = ""
    links: Annotated[
        list[WebAddress],
        Field(max_length=8),
        AfterValidator(lambda urls: [u for u in urls if is_social(u)]),
    ] = []
    summary: Annotated[str, AfterValidator(_lines), Field(max_length=2000)] = ""
    level: Literal["", "student", "entry", "experienced", "manager", "senior"] = ""
    # Whole years of work; 0 is under a year and 30 is 30 or more.
    years: Annotated[int, Field(ge=0, le=30)] | None = None


class Personal(Out):
    """Never sent to the AI, never part of a score or a search. Joining needs the first three;
    after that the person can change or clear all of it."""

    birth: BirthDate = ""
    gender: Literal["", "female", "male"] = ""
    nationality: Line = ""
    military: Military = ""
    marital: Marital = ""
    licence: Literal["", "yes", "no"] = ""


class Item(Out):
    """Set by the server; send it back to keep the same item."""

    id: Annotated[str, Field(max_length=40)] = ""


class Work(Item):
    type: JobType | Literal[""] = ""
    title: Line = ""
    company: Line = ""
    place: Line = ""
    start: When = ""
    end: When = ""
    now: bool = False
    details: Paragraphs = ""

    @model_validator(mode="after")
    def _named(self) -> "Work":
        if not (self.title or self.company):
            raise ValueError("Add a job title or a company.")
        self.now = self.now or is_now(self.end)
        if self.now:
            self.end = ""
        return self


class Education(Item):
    """A degree, or a course or training (its name is in `degree`)."""

    kind: Literal["degree", "course"] = "degree"
    level: Literal["", "high_school", "diploma", "bachelor", "master", "doctorate"] = ""
    degree: Line = ""
    school: Line = ""
    start: When = ""
    end: When = ""
    grade: Line = ""
    details: Paragraphs = ""

    @model_validator(mode="after")
    def _named(self) -> "Education":
        if not (self.degree or self.school):
            raise ValueError("Add a degree or a school.")
        return self


class Project(Item):
    name: Line = ""
    link: OptionalAddress = ""
    details: Paragraphs = ""

    @model_validator(mode="after")
    def _named(self) -> "Project":
        if not self.name:
            raise ValueError("Give the project a name.")
        return self


class Achievement(Item):
    kind: Literal["award", "publication", "volunteering", "other"] = "award"
    title: Line = ""
    org: Line = ""
    year: Annotated[str, Field(pattern=r"^(\d{4})?$")] = ""

    @model_validator(mode="after")
    def _named(self) -> "Achievement":
        if not self.title:
            raise ValueError("Give the achievement a title.")
        return self


class Certificate(Out):
    name: Line = ""
    issuer: Line = ""
    year: Annotated[str, Field(pattern=r"^(\d{4})?$")] = ""

    @model_validator(mode="before")
    @classmethod
    def _from_name(cls, value: Any) -> Any:
        """A CV gives only the name, and so did profiles before December 2026."""
        return {"name": value} if isinstance(value, str) else value


def _once(certificates: list[Certificate]) -> list[Certificate]:
    first: dict[str, Certificate] = {}
    for c in certificates:
        if c.name:
            first.setdefault(c.name.casefold(), c)
    return list(first.values())


class Skills(Out):
    skills: CleanList = []
    languages: CleanList = []
    certificates: Annotated[list[Certificate], Field(max_length=200), AfterValidator(_once)] = []


class Wishes(Out):
    """Only for the person: never sent to the AI and never shown to anyone."""

    search: Literal["", "looking", "open", "not_looking"] = ""
    types: Annotated[list[JobType], Field(max_length=6)] = []
    roles: CleanList = []
    places: CleanList = []
    ways: Annotated[list[Literal["remote", "hybrid", "onsite"]], Field(max_length=3)] = []
    relocate: Literal["", "yes", "no"] = ""
    start: Line = ""
    # A month, after tax and insurance.
    salary: Annotated[int, Field(ge=0, le=1_000_000_000)] | None = None
    currency: Annotated[str, Field(pattern=r"^([A-Z]{3})?$")] = ""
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

    achievements: Annotated[list[Achievement], Field(max_length=MAX_ITEMS)] = []
    wishes: Wishes = Wishes()
    personal: Personal = Personal()


def _answered(text: str) -> str:
    if not text:
        raise ValueError("This answer is needed.")
    return text


def _callable(phone: str) -> str:
    if not re.fullmatch(r"\+?[\d\s().\-/]+", phone) or not 7 <= len(re.sub(r"\D", "", phone)) <= 15:
        raise ValueError("Enter your phone number with its country code.")
    return phone


Answered = Annotated[Line, AfterValidator(_answered)]


class AboutYouIn(BaseModel):
    """Step 2 of joining, one screen at a time: send only the answers on that screen."""

    birth: Annotated[BirthDate, AfterValidator(_answered)] = ""
    gender: Annotated[Literal["", "female", "male"], AfterValidator(_answered)] = ""
    nationality: Answered = ""
    country: Answered = ""
    city: Answered = ""
    phone: Annotated[Phone, AfterValidator(_callable)] = ""
    military: Military = ""
    marital: Marital = ""
    # The date of the privacy notice shown with the questions.
    cv_consent: str = Field(pattern=f"^{CONSENT_VERSION}$")
    # The last screen. Refused while a required answer is missing.
    finish: bool = False


class GuideOut(Out):
    """Which steps of the guide on Home are done."""

    cv: bool
    profile: bool
    check: bool
    tailor: bool
    share: bool
    # Their latest check: the job a CV can be tailored to.
    assessment_id: int | None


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


# What the person can show on a public profile. Name, headline and summary are always there.
Shown = Literal[
    "photo", "place", "links", "work", "education", "skills", "projects", "achievements",
    "wishes", "salary", "visa", "email", "phone",
    "birth", "gender", "nationality", "military", "marital", "licence",
]  # fmt: skip


class SharingIn(BaseModel):
    on: bool
    # Left out: keep the last choice.
    show: Annotated[list[Shown], Field(max_length=30)] | None = None
    # The notice the person agreed to. Needed when a private profile becomes public.
    consent: str | None = Field(None, pattern=f"^{CONSENT_VERSION}$")


class SharingOut(Out):
    on: bool
    slug: str
    show: list[Shown]


class CandidateProfileOut(ProfilePatch):
    # Changes with each new photo; empty when there is none.
    photo: str
    sharing: SharingOut
    fill: FillOut | None


class PublicProfileOut(ProfilePatch):
    """What the person chose to show; everything else is empty."""

    name: str
    email: str
    photo: str
