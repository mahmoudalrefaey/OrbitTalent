"""A job seeker's private profile: what they confirmed about themselves, suggestions read from
a CV, and the facts tailoring may use.

Nothing gets into a profile without the person saving it. Suggestions are always the CV's own
words: whatever the AI says that isn't in the CV is dropped.
"""

import re
import unicodedata
import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.dates import in_words, to_month
from app.core.errors import conflict
from app.models import CandidateProfile, Profile, ProfileFill
from app.schemas.profile import (
    MAX_ITEMS,
    About,
    Certificate,
    Education,
    Facts,
    Item,
    ProfilePatch,
    Project,
    Skills,
    Suggested,
    Work,
)
from app.services import privacy
from app.services.candidates import enqueue_object_deletion
from app.services.cascade.llm_tiers import UNTRUSTED
from app.services.profile import basics

FILL_VERSION = "2026-12-30.1"
SECTIONS = (
    "about", "work", "education", "skills", "projects", "achievements", "wishes", "personal",
)  # fmt: skip

# ============================================================================ reading a CV

FILL_SYSTEM = (
    "You copy facts from a CV into a form. Copy the CV's own words exactly: never reword, "
    "translate, summarise, correct or complete anything, and leave a field empty when the CV "
    "doesn't say it. List jobs, education and projects in the CV's order, one entry each. Put "
    "each bullet or sentence about an entry on its own line in `details`. Copy dates as "
    "written; for a job that hasn't ended, copy the word the CV uses, such as Present. Leave "
    "out anything that is only a label. Private details were replaced with labels: [name], "
    "[email], [phone], [link], [address], [private] and [references]. Never guess what one "
    "hides. Copy a [name] label only when it is inside a sentence, and never copy the others. "
    + UNTRUSTED
)


class DraftWork(BaseModel):
    title: str
    company: str
    start: str
    end: str
    details: str


class DraftEducation(BaseModel):
    degree: str
    school: str
    start: str
    end: str
    details: str


class DraftProject(BaseModel):
    name: str
    details: str


class Draft(BaseModel):
    headline: str = Field(description="The professional title at the top of the CV, if any.")
    summary: str = Field(description="The CV's own summary or profile paragraph, if any.")
    work: list[DraftWork]
    education: list[DraftEducation]
    skills: list[str] = Field(description="Skills and tools, one per item.")
    languages: list[str] = Field(description="Spoken languages, with the level if given.")
    certificates: list[str]
    projects: list[DraftProject]


def fill_prompt(cv_text: str) -> str:
    return f"<cv>\n{cv_text}\n</cv>\n\nFill the form from this CV."


def _squash(text: str) -> tuple[str, list[int]]:
    """Letters, digits, + and # only, and where each one sits in `text`."""
    out: list[str] = []
    at: list[int] = []
    for i, ch in enumerate(text):
        for c in unicodedata.normalize("NFKC", ch).casefold():
            if _solid(c):
                out.append(c)
                at.append(i)
    return "".join(out), at


def _solid(ch: str) -> bool:
    return ch.isalnum() or ch in "+#"


# What a [name] label inside a sentence may stand for.
_ANY_NAME = r".{2,60}?"


def own_words(said: str, cv_text: str) -> str | None:
    """The part of the CV that says this, exactly as the person wrote it, or None. Spaces,
    line breaks, bullets and capitals may differ, but only whole words match."""
    said = said.strip()
    pieces = [_squash(p)[0] for p in said.split(privacy.NAME)]
    if not any(pieces) or privacy.LABEL.search(said.replace(privacy.NAME, "")):
        return None
    starts_with_name, ends_with_name = not pieces[0], not pieces[-1]
    core = pieces[starts_with_name : len(pieces) - ends_with_name]
    squashed, at = _squash(cv_text)
    pattern = re.compile(_ANY_NAME.join(re.escape(p) for p in core))
    begin = 0
    while found := pattern.search(squashed, begin):
        begin = found.start() + 1
        start, end = at[found.start()], at[found.end() - 1] + 1
        before, after = cv_text[:start], cv_text[end:]
        if (before and _solid(before[-1])) or (after and _solid(after[0])):
            continue
        if starts_with_name:
            name = _name_beside(re.split(r"[\n.,!?:;|]\s*", before)[-1].split()[::-1])
            if not name:
                continue
            start = before.rindex(name[-1])
        elif before.endswith(said[0]):  # the dot of .NET, an opening bracket
            start -= 1
        if ends_with_name:
            name = _name_beside(re.split(r"[\n.,!?:;|]", after)[0].split())
            if not name:
                continue
            end += after.index(name[-1]) + len(name[-1])
        elif after.startswith(said[-1]):  # a full stop, a closing bracket
            end += 1
        return " ".join(cv_text[start:end].split())
    return None


def _name_beside(words: list[str]) -> list[str]:
    """The words of a name, nearest first: up to four that aren't lowercase, or just one."""
    name: list[str] = []
    for word in words[:4]:
        if word[0].islower():
            break
        name.append(word)
    return name or words[:1]


def suggest(draft: Draft, cv_text: str) -> Facts:
    """The draft with everything the CV doesn't say removed, plus the contact details that our
    own rules find (the AI never sees those)."""

    def keep(said: str, limit: int = 200) -> str:
        found = own_words(said, cv_text) or ""
        return found if len(found) <= limit else ""

    def paragraphs(said: str, limit: int = 3000) -> str:
        lines = [keep(ln, limit) for ln in said.split("\n")]
        text = "\n".join(ln for ln in lines if ln)
        return text if len(text) <= limit else text[:limit].rsplit("\n", 1)[0]

    def each(values: list[str]) -> list[str]:
        return [v for v in (keep(s, 120) for s in values) if v]

    where = basics(cv_text)
    phone, links = privacy.contacts(cv_text)
    work = [
        Work(
            title=keep(w.title),
            company=keep(w.company),
            start=keep(w.start, 40),
            end=keep(w.end, 40),
            details=paragraphs(w.details),
        )
        for w in draft.work
        if keep(w.title) or keep(w.company)
    ]
    education = [
        Education(
            degree=keep(e.degree),
            school=keep(e.school),
            start=keep(e.start, 40),
            end=keep(e.end, 40),
            details=paragraphs(e.details),
        )
        for e in draft.education
        if keep(e.degree) or keep(e.school)
    ]
    projects = [
        Project(name=keep(p.name), details=paragraphs(p.details))
        for p in draft.projects
        if keep(p.name)
    ]
    return Facts(
        about=About(
            headline=keep(draft.headline),
            city=where.city or "",
            country=where.country or "",
            phone=phone,
            links=links,
            summary=paragraphs(draft.summary, 2000),
        ),
        work=work[:MAX_ITEMS],
        education=education[:MAX_ITEMS],
        skills=Skills(
            skills=each(draft.skills)[:200],
            languages=each(draft.languages)[:200],
            certificates=each(draft.certificates)[:200],
        ),
        projects=projects[:MAX_ITEMS],
    )


# ============================================================================ the profile


def read(db: Session, user_id: UUID, *, lock: bool = False) -> ProfilePatch:
    row = db.get(CandidateProfile, user_id, with_for_update=lock)
    if row is None:
        return ProfilePatch()
    p = ProfilePatch.model_validate({s: getattr(row, s) for s in SECTIONS})
    p.work.sort(key=_recent, reverse=True)
    p.education.sort(key=_recent, reverse=True)
    return p


def _recent(x: Work | Education) -> tuple[bool, str, str]:
    """Newest first; dates we can't read go last."""
    start, end = to_month(x.start) or "", to_month(x.end) or ""
    return (isinstance(x, Work) and x.now, end or start, start)


def _write(db: Session, user_id: UUID, p: ProfilePatch, sections: Iterable[str]) -> None:
    db.execute(insert(CandidateProfile).values(user_id=user_id).on_conflict_do_nothing())
    row = db.get(CandidateProfile, user_id, with_for_update=True)
    assert row is not None
    dumped = p.model_dump(mode="json")
    for s in sections:
        setattr(row, s, dumped[s])
    db.flush()


def _with_ids[T: Item](items: list[T]) -> list[T]:
    seen: set[str] = set()
    for item in items:
        if not item.id or item.id in seen:
            item.id = uuid.uuid4().hex
        seen.add(item.id)
    return items


def save(db: Session, user_id: UUID, patch: ProfilePatch) -> None:
    for items in (patch.work, patch.education, patch.projects, patch.achievements):
        _with_ids(items)
    _write(db, user_id, patch, patch.model_fields_set)


def clear(db: Session, user_id: UUID) -> None:
    photo = db.scalar(
        delete(CandidateProfile)
        .where(CandidateProfile.user_id == user_id)
        .returning(CandidateProfile.photo_path)
    )
    enqueue_object_deletion(db, [photo] if photo else [])
    db.execute(delete(ProfileFill).where(ProfileFill.user_id == user_id))


def _same(a: Item, b: Item) -> bool:
    """The same job, course or project. Two stays at one company start in different years."""

    def key(x: Item) -> tuple[str, ...]:
        names = (x.title, x.company) if isinstance(x, Work) else ()
        names = (x.degree, x.school) if isinstance(x, Education) else names
        names = (x.name,) if isinstance(x, Project) else names
        return tuple(_squash(n)[0] for n in names)

    def year(x: Item) -> str:
        m = re.search(r"(?:19|20)\d{2}", getattr(x, "start", ""))
        return m.group(0) if m else ""

    return key(a) == key(b) and (not (year(a) and year(b)) or year(a) == year(b))


def photo_path(db: Session, user_id: UUID) -> str | None:
    return db.scalar(select(CandidateProfile.photo_path).where(CandidateProfile.user_id == user_id))


def set_photo(db: Session, user_id: UUID, path: str | None) -> None:
    """Use this file as the photo, or none. The old file is deleted by the worker."""
    db.execute(insert(CandidateProfile).values(user_id=user_id).on_conflict_do_nothing())
    row = db.get(CandidateProfile, user_id, with_for_update=True, populate_existing=True)
    assert row is not None
    enqueue_object_deletion(db, [row.photo_path] if row.photo_path else [])
    row.photo_path = path
    db.flush()


def compare(suggested: dict[str, Any], mine: ProfilePatch) -> Suggested:
    """The suggestions, with what the profile already has marked or left out."""
    out = Suggested.model_validate(suggested)
    for new, old in (
        (out.work, mine.work),
        (out.education, mine.education),
        (out.projects, mine.projects),
    ):
        for item in new:
            item.already = any(_same(item, o) for o in old)
    for field in Skills.model_fields:
        have = {_said(s) for s in getattr(mine.skills, field)}
        rest = [s for s in getattr(out.skills, field) if _said(s) not in have]
        setattr(out.skills, field, rest)
    return out


def _said(skill: str | Certificate) -> str:
    return (skill if isinstance(skill, str) else skill.name).casefold()


def accept(db: Session, user_id: UUID, chosen: Facts) -> None:
    """Add what the person ticked, and finish with these suggestions."""
    done = db.execute(
        delete(ProfileFill)
        .where(ProfileFill.user_id == user_id, ProfileFill.status == "ready")
        .returning(ProfileFill.user_id)
    ).first()
    if done is None:
        raise conflict("These suggestions were already used. Fill from your CV again to get more.")
    mine = read(db, user_id, lock=True)
    for field in chosen.about.model_fields_set:
        value = getattr(chosen.about, field)
        if value:
            setattr(mine.about, field, value)
    for field in ("work", "education", "projects"):
        new = [i.model_copy(update={"id": ""}) for i in getattr(chosen, field)]
        merged = [*getattr(mine, field), *new]
        if len(merged) > MAX_ITEMS:
            raise conflict(f"A profile can hold up to {MAX_ITEMS} of each. Remove some first.")
        setattr(mine, field, _with_ids(merged))
    for field in Skills.model_fields:
        both = [*getattr(mine.skills, field), *getattr(chosen.skills, field)]
        setattr(mine.skills, field, both)
    # Runs the same checks as saving by hand (duplicates, lengths).
    checked = ProfilePatch.model_validate(mine.model_dump())
    _write(db, user_id, checked, ("about", "work", "education", "skills", "projects"))


# ============================================================================ tailoring

MAX_FACTS = 80
MAX_FACT_CHARS = 900


@dataclass(frozen=True)
class Fact:
    id: str
    label: str  # what the person sees
    text: str  # their own words, for checking an edit on the server
    safe: str  # without private details, for the AI


def facts_for_ai(db: Session, user_id: UUID, redactor: privacy.Redactor) -> list[Fact]:
    """Confirmed work, education, projects and skills. The headline, summary, contact details
    and job wishes are never included."""
    p = read(db, user_id)
    found: list[tuple[str, str]] = []

    def dates(x: Work | Education) -> str:
        end = "Present" if isinstance(x, Work) and x.now else in_words(x.end)
        return " - ".join(d for d in (in_words(x.start), end) if d)

    for w in p.work:
        label = ", ".join(x for x in (w.title, w.company) if x)
        found.append((label, "\n".join(x for x in (f"Job: {label}", dates(w), w.details) if x)))
    for pr in p.projects:
        found.append((pr.name, f"Project: {pr.name}\n{pr.details}".strip()))
    for e in p.education:
        label = ", ".join(x for x in (e.degree, e.school) if x)
        kind = "Course" if e.kind == "course" else "Education"
        level = e.level.replace("_", " ").capitalize()
        grade = f"Grade: {e.grade}" if e.grade else ""
        rows = (f"{kind}: {label}", level, dates(e), grade, e.details)
        text = "\n".join(x for x in rows if x)
        found.append((label, text))
    for kind, values in (
        ("Skill", p.skills.skills),
        ("Language", p.skills.languages),
    ):
        found += [(v, f"{kind}: {v}") for v in values]

    for c in p.skills.certificates:
        said = ", ".join(x for x in (c.name, c.issuer, c.year) if x)
        found.append((c.name, f"Certificate: {said}"))

    account = db.get(Profile, user_id)
    named = privacy.Redactor(f"Name: {account.name}") if account and account.name else None

    def clean(text: str) -> str:
        out = redactor.typed(text)
        return named.fragment(out) if named else out

    out = []
    for i, (label, text) in enumerate(found[:MAX_FACTS], start=1):
        text = text[:MAX_FACT_CHARS]
        out.append(Fact(f"P{i}", label, text, clean(text)))
    return out
