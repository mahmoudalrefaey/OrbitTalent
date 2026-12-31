"""A job seeker's profile: what they confirmed about themselves, what they share, suggestions
read from a CV, and the facts tailoring may use. Private unless the person switches sharing on.

Nothing gets into a profile without the person saving it. Suggestions are always the CV's own
words: whatever the AI says that isn't in the CV is dropped.
"""

import re
import secrets
import unicodedata
import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, get_args
from uuid import UUID

from fastapi import HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core import glyphs
from app.core.dates import in_words, to_month
from app.core.errors import conflict
from app.models import (
    Assessment,
    CandidateProfile,
    CVDocument,
    CVWording,
    Profile,
    ProfileFill,
)
from app.schemas.profile import (
    MAX_ITEMS,
    About,
    Certificate,
    Education,
    Facts,
    GuideOut,
    Item,
    Personal,
    ProfilePatch,
    Project,
    PublicProfileOut,
    SharingIn,
    SharingOut,
    Shown,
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
    phone, links, website = privacy.contacts(cv_text)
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
            portfolio=website,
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
    # A page left open since before private signs were understood may still send them.
    dumped = glyphs.mend(p.model_dump(mode="json"), "Inter")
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


# What joining asks for, by the section that keeps it. Military service and marital status are
# asked too, but they can stay empty.
REQUIRED = {"personal": ("birth", "gender", "nationality"), "about": ("country", "city", "phone")}
ASKED = {**REQUIRED, "personal": (*REQUIRED["personal"], "military", "marital")}


def answer(db: Session, user_id: UUID, answers: dict[str, str]) -> bool:
    """Save some answers of step 2, leaving everything else as it is stored. True when every
    required answer is there."""
    db.execute(insert(CandidateProfile).values(user_id=user_id).on_conflict_do_nothing())
    row = db.get(CandidateProfile, user_id, with_for_update=True, populate_existing=True)
    assert row is not None
    for section, fields in ASKED.items():
        new = {f: glyphs.mend(answers[f], "Inter") for f in fields if f in answers}
        if new:
            setattr(row, section, {**getattr(row, section), **new})
    db.flush()
    return all(
        str(getattr(row, section).get(f) or "").strip()
        for section, fields in REQUIRED.items()
        for f in fields
    )


def guide(db: Session, user_id: UUID) -> GuideOut:
    mine = read(db, user_id)

    def has_cv(tailored: bool) -> bool:
        made_here = CVDocument.derived_from_id.is_not(None)
        found = select(CVDocument.id).where(
            CVDocument.user_id == user_id, made_here if tailored else ~made_here
        )
        return db.scalar(select(found.exists())) is True

    latest = db.scalar(
        select(Assessment.id)
        .where(Assessment.user_id == user_id, Assessment.status != "failed")
        .order_by(Assessment.id.desc())
        .limit(1)
    )
    return GuideOut(
        cv=has_cv(tailored=False),
        profile=bool(mine.work or mine.education or mine.skills.skills),
        check=latest is not None,
        tailor=has_cv(tailored=True),
        share=sharing(db, user_id).on,
        assessment_id=latest,
    )


def clear(db: Session, user_id: UUID) -> None:
    photo = db.scalar(
        delete(CandidateProfile)
        .where(CandidateProfile.user_id == user_id)
        .returning(CandidateProfile.photo_path)
    )
    enqueue_object_deletion(db, [photo] if photo else [])
    db.execute(delete(ProfileFill).where(ProfileFill.user_id == user_id))
    db.execute(delete(CVWording).where(CVWording.user_id == user_id))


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


def photo_name(path: str | None) -> str:
    return (path or "").rsplit("/", 1)[-1].removesuffix(".jpg")


# ============================================================================ sharing

CAN_SHOW: tuple[Shown, ...] = get_args(Shown)
PERSONAL = tuple(Personal.model_fields)
# Money, permits, contact and personal details stay hidden until the person shows them.
_HIDDEN_AT_FIRST = {"salary", "visa", "email", "phone", *PERSONAL}


def sharing(db: Session, user_id: UUID) -> SharingOut:
    row = db.get(CandidateProfile, user_id, populate_existing=True)
    if row is None:
        return SharingOut(on=False, slug="", show=_shown(None))
    return SharingOut(on=row.shared, slug=row.share_slug or "", show=_shown(row.share_show))


def _shown(saved: list[str] | None) -> list[Shown]:
    if saved is None:
        return [s for s in CAN_SHOW if s not in _HIDDEN_AT_FIRST]
    return [s for s in CAN_SHOW if s in saved]


def share(db: Session, user_id: UUID, wanted: SharingIn) -> None:
    db.execute(insert(CandidateProfile).values(user_id=user_id).on_conflict_do_nothing())
    row = db.get(CandidateProfile, user_id, with_for_update=True, populate_existing=True)
    assert row is not None
    if wanted.on and not row.shared:
        if wanted.consent is None:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Agree to make your profile public first.",
            )
        row.share_consent_at = datetime.now(UTC)
        row.share_consent_version = wanted.consent
        row.share_slug = row.share_slug or secrets.token_urlsafe(12)
    row.shared = wanted.on
    if wanted.show is not None:
        row.share_show = _shown(list(wanted.show))
    db.flush()


def _public_row(db: Session, slug: str) -> CandidateProfile | None:
    return db.scalar(
        select(CandidateProfile).where(CandidateProfile.share_slug == slug, CandidateProfile.shared)
    )


def public(db: Session, slug: str) -> PublicProfileOut | None:
    """Built up from an empty profile, so a detail nobody listed here can't slip out."""
    row = _public_row(db, slug)
    if row is None:
        return None
    account = db.get(Profile, row.user_id)
    if account is None:
        return None
    mine = read(db, row.user_id)
    show = set(_shown(row.share_show))
    out = PublicProfileOut(
        name=account.name or "",
        email=account.email if "email" in show else "",
        photo=photo_name(row.photo_path) if "photo" in show else "",
        about=About(headline=mine.about.headline, summary=mine.about.summary),
    )
    for part, fields in (
        ("place", ("city", "country")),
        ("links", ("portfolio", "links")),
        ("work", ("level", "years")),
        ("phone", ("phone", "phone2")),
    ):
        if part in show:
            for f in fields:
                setattr(out.about, f, getattr(mine.about, f))
    for section in ("work", "education", "skills", "projects", "achievements"):
        if section in show:
            setattr(out, section, getattr(mine, section))
    for part, fields in (
        ("wishes", ("search", "types", "roles", "places", "ways", "relocate", "start")),
        ("salary", ("salary", "currency")),
        ("visa", ("visa",)),
    ):
        if part in show:
            for f in fields:
                setattr(out.wishes, f, getattr(mine.wishes, f))
    for f in PERSONAL:
        if f in show:
            value = getattr(mine.personal, f)
            setattr(out.personal, f, "" if value == "prefer_not" else value)
    return out


def public_photo(db: Session, slug: str) -> str | None:
    row = _public_row(db, slug)
    return row.photo_path if row is not None and "photo" in _shown(row.share_show) else None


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
    named = None
    if account and account.name:
        named = privacy.Redactor(f"Name: {account.name}", websites=redactor.websites)

    def clean(text: str) -> str:
        out = redactor.typed(text)
        return named.fragment(out) if named else out

    out = []
    for i, (label, text) in enumerate(found[:MAX_FACTS], start=1):
        text = text[:MAX_FACT_CHARS]
        out.append(Fact(f"P{i}", label, text, clean(text)))
    return out
