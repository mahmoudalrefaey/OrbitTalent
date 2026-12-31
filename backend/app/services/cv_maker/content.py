"""A profile, plus what the person chose to include, as the content of a CV. It only ever says
what the profile says: the words added here are titles, months and labels."""

import re
from collections.abc import Callable, Iterable
from typing import Any

from app.schemas.cv_maker import (
    Choices,
    Contact,
    Content,
    Entry,
    MakerItem,
    MakerPart,
    Section,
)
from app.schemas.profile import Education, Personal, ProfilePatch, Work
from app.services.parsing import has_readable_text
from app.services.tailoring.spans import Unit, norm

EN: dict[str, Any] = {
    "summary": "Summary",
    "work": "Experience",
    "education": "Education",
    "courses": "Courses",
    "skills": "Skills",
    "projects": "Projects",
    "certificates": "Certificates",
    "languages": "Languages",
    "award": "Awards",
    "publication": "Publications",
    "volunteering": "Volunteering",
    "other": "Achievements",
    "personal": "Personal details",
    "now": "Present",
    "comma": ", ",
    "grade": "Grade",
    "birth": "Birth date",
    "nationality": "Nationality",
    "gender": "Gender",
    "military": "Military service",
    "marital": "Marital status",
    "licence": "Driving licence",
    "months": "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(),
    "types": {
        "part_time": "Part-time",
        "freelance": "Freelance",
        "internship": "Internship",
        "shifts": "Shifts",
        "volunteering": "Volunteering",
    },
    "words": {
        "female": "Female",
        "male": "Male",
        "completed": "Completed",
        "exempted": "Exempted",
        "postponed": "Postponed",
        "serving": "Serving now",
        "single": "Single",
        "married": "Married",
        "divorced": "Divorced",
        "widowed": "Widowed",
        "yes": "Yes",
    },
}
AR: dict[str, Any] = {
    "summary": "نبذة عني",
    "work": "الخبرات العملية",
    "education": "التعليم",
    "courses": "الدورات التدريبية",
    "skills": "المهارات",
    "projects": "المشاريع",
    "certificates": "الشهادات",
    "languages": "اللغات",
    "award": "الجوائز",
    "publication": "المنشورات",
    "volunteering": "العمل التطوعي",
    "other": "الإنجازات",
    "personal": "البيانات الشخصية",
    "now": "حتى الآن",
    "comma": "، ",
    "grade": "التقدير",
    "birth": "تاريخ الميلاد",
    "nationality": "الجنسية",
    "gender": "النوع",
    "military": "الخدمة العسكرية",
    "marital": "الحالة الاجتماعية",
    "licence": "رخصة القيادة",
    "months": "يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر".split(),
    "types": {
        "part_time": "دوام جزئي",
        "freelance": "عمل حر",
        "internship": "تدريب",
        "shifts": "ورديات",
        "volunteering": "تطوع",
    },
    "words": {
        "female": "أنثى",
        "male": "ذكر",
        "completed": "أدّى الخدمة",
        "exempted": "معفى",
        "postponed": "مؤجل",
        "serving": "يؤدي الخدمة حاليًا",
        "single": "أعزب",
        "married": "متزوج",
        "divorced": "مطلق",
        "widowed": "أرمل",
        "yes": "نعم",
    },
}
# Arabic says these differently of a woman, and of someone who left the gender out.
AR_FEMALE = {
    "completed": "أدّت الخدمة",
    "exempted": "معفاة",
    "postponed": "مؤجلة",
    "serving": "تؤدي الخدمة حاليًا",
    "single": "عزباء",
    "married": "متزوجة",
    "divorced": "مطلقة",
    "widowed": "أرملة",
}
AR_EITHER = {
    "completed": "تم أداء الخدمة",
    "exempted": "إعفاء",
    "postponed": "تأجيل",
    "serving": "في الخدمة حاليًا",
    "single": "أعزب / عزباء",
    "married": "متزوج / متزوجة",
    "divorced": "مطلق / مطلقة",
    "widowed": "أرمل / أرملة",
}
KINDS = ("award", "publication", "volunteering", "other")
# Answers that say nothing about the person: never on a CV.
NO_ANSWER = ("", "prefer_not", "no", "not_applicable")
SKILL_DOT = " · "

# ============================================================================ building


def _when(value: str, t: dict[str, Any]) -> str:
    if len(value) == 7 and value[4] == "-":
        return f"{t['months'][int(value[5:]) - 1]} {value[:4]}"
    return value


def _span(x: Work | Education, t: dict[str, Any]) -> str:
    end = t["now"] if isinstance(x, Work) and x.now else _when(x.end, t)
    return " – ".join(dict.fromkeys(p for p in (_when(x.start, t), end) if p))


def short(url: str) -> str:
    return url.split("://", 1)[-1].removeprefix("www.").rstrip("/")


def _lines(text: str) -> list[str]:
    bare = (ln.strip().lstrip("•▪◦‣·*-–—●○ ").strip() for ln in text.split("\n"))
    return [ln for ln in bare if ln]


def _join(t: dict[str, Any], *parts: str) -> str:
    """With the comma of the words around it: two English words keep theirs on an Arabic CV."""
    out = ""
    for part in filter(None, parts):
        arabic, latin = re.search(r"[\u0621-\u064a]", out + part), re.search("[A-Za-z]", out + part)
        comma = t["comma"] if bool(arabic) == bool(latin) else (AR if arabic else EN)["comma"]
        out += comma + part if out else part
    return out


def _fact(me: Personal, key: str, t: dict[str, Any]) -> str:
    value = getattr(me, key)
    if value in NO_ANSWER:
        return ""
    if key == "birth":
        y, m, d = value.split("-")
        return f"{int(d)} {t['months'][int(m) - 1]} {y}"
    if key == "nationality":
        return value
    words = t["words"]
    if t is AR and me.gender != "male":
        words = words | (AR_FEMALE if me.gender else AR_EITHER)
    return words[value]


def _key(part: str, x: Any) -> str:
    """How `Choices.hide` names an item. A certificate has no id; its name is unique."""
    return f"{part}:{getattr(x, 'id', '') or getattr(x, 'name', '').casefold()}"


def _work(w: Work, t: dict[str, Any]) -> Entry:
    return Entry(
        title=w.title or w.company,
        org=_join(t, w.company if w.title else "", w.place, t["types"].get(w.type, "")),
        dates=_span(w, t),
        lines=_lines(w.details),
    )


def _education(e: Education, t: dict[str, Any]) -> Entry:
    grade = f"{t['grade']}: {e.grade}" if e.grade else ""
    return Entry(
        title=e.degree or e.school,
        org=_join(t, e.school if e.degree else "", grade),
        dates=_span(e, t),
        lines=_lines(e.details),
    )


def _of_kind(items: Iterable[Any], kind: str) -> list[Any]:
    return [x for x in items if x.kind == kind]


def build(p: ProfilePatch, name: str, email: str, choices: Choices) -> Content:
    t = AR if choices.lang == "ar" else EN
    hide = set(choices.hide)
    a = p.about
    contact = [Contact(text=email, link=f"mailto:{email}")]
    if (phone := a.phone or a.phone2) and "phone" not in hide:
        contact.append(Contact(text=phone))
    if (place := _join(t, a.city, a.country)) and "place" not in hide:
        contact.append(Contact(text=place))
    if "links" not in hide:
        contact += [Contact(text=short(u), link=u) for u in [a.portfolio, *a.links] if u]

    sections: list[Section] = []

    def add(part: str, sid: str, **has: Any) -> None:
        if part not in hide and any(has.values()):
            sections.append(Section(id=sid, title=t[sid], **has))

    def entries(part: str, items: Iterable[Any], make: Callable[[Any], Entry]) -> list[Entry]:
        return [make(x) for x in items if _key(part, x) not in hide]

    add("summary", "summary", text=" ".join(a.summary.split()))
    add("work", "work", entries=entries("work", p.work, lambda w: _work(w, t)))
    for sid, kind in (("education", "degree"), ("courses", "course")):
        chosen = entries("education", _of_kind(p.education, kind), lambda e: _education(e, t))
        add("education", sid, entries=chosen)
    add("skills", "skills", words=p.skills.skills)
    add(
        "projects",
        "projects",
        entries=entries(
            "projects",
            p.projects,
            lambda x: Entry(title=x.name, link=x.link, lines=_lines(x.details)),
        ),
    )
    add(
        "certificates",
        "certificates",
        entries=entries(
            "certificates",
            p.skills.certificates,
            lambda c: Entry(title=c.name, org=c.issuer, dates=c.year),
        ),
    )
    add("languages", "languages", words=p.skills.languages)
    for kind in KINDS:
        chosen = entries(
            "achievements",
            _of_kind(p.achievements, kind),
            lambda x: Entry(title=x.title, org=x.org, dates=x.year),
        )
        add("achievements", kind, entries=chosen)
    facts = [(k, _fact(p.personal, k, t)) for k in dict.fromkeys(choices.personal)]
    add("personal", "personal", words=[f"{t[k]}: {v}" for k, v in facts if v])
    return Content(
        lang=choices.lang, name=name, headline=a.headline, contact=contact, sections=sections
    )


def thin(c: Content) -> list[str]:
    """What's missing for this to be a CV and not a half-empty page."""
    missing = [] if c.name else ["name"]
    if not any(s.id in ("work", "education", "courses", "projects") for s in c.sections):
        missing.append("history")
    if not has_readable_text("\n".join(_all_text(c))):  # we couldn't check it for a job either
        missing.append("more")
    return missing


def as_text(c: Content) -> str:
    """The CV as plain text, a line for each line, for checking it against a job. Every word is
    known here; reading it back from the PDF could only make mistakes."""
    parts = [[c.name, c.headline, SKILL_DOT.join(x.text for x in c.contact)]]
    for s in c.sections:
        lines = [s.title, s.text, SKILL_DOT.join(s.words)]
        for e in s.entries:
            lines += [f"{e.title} {e.dates}".strip(), e.org, short(e.link), *e.lines]
        parts.append(lines)
    return "\n\n".join("\n".join(filter(None, lines)) for lines in parts)


def _all_text(c: Content) -> Iterable[str]:
    yield from (c.name, c.headline, *(x.text for x in c.contact))
    for s in c.sections:
        yield from (s.title, s.text, *s.words)
        for e in s.entries:
            yield from (e.title, e.org, e.dates, *e.lines)


# ============================================================================ what to offer


def offer(p: ProfilePatch) -> tuple[list[MakerItem], list[MakerPart], list[MakerItem]]:
    """Contact details, parts and personal details the profile has something in."""
    a = p.about
    contact = [
        ("phone", a.phone or a.phone2),
        ("place", _join(EN, a.city, a.country)),
        ("links", _join(EN, *(short(u) for u in [a.portfolio, *a.links] if u))),
    ]
    items: dict[str, list[tuple[str, Entry]]] = {
        "work": [(_key("work", w), _work(w, EN)) for w in p.work],
        "education": [(_key("education", e), _education(e, EN)) for e in p.education],
        "projects": [(_key("projects", x), Entry(title=x.name)) for x in p.projects],
        "certificates": [
            (_key("certificates", c), Entry(title=c.name, org=c.issuer, dates=c.year))
            for c in p.skills.certificates
        ],
        "achievements": [
            (_key("achievements", x), Entry(title=x.title, org=x.org, dates=x.year))
            for x in p.achievements
        ],
    }
    has = {
        "summary": a.summary,
        "work": p.work,
        "education": p.education,
        "skills": p.skills.skills,
        "projects": p.projects,
        "certificates": p.skills.certificates,
        "languages": p.skills.languages,
        "achievements": p.achievements,
    }
    parts = [
        MakerPart(
            id=part,
            items=[
                MakerItem(
                    id=key, title=e.title, note=SKILL_DOT.join(x for x in (e.org, e.dates) if x)
                )
                for key, e in items.get(part, [])
            ],
        )
        for part, value in has.items()
        if value
    ]
    keys = ("birth", "nationality", "gender", "military", "marital", "licence")
    personal = [(k, _fact(p.personal, k, EN)) for k in keys]
    return (
        [MakerItem(id=k, title=v, note="") for k, v in contact if v],
        parts,
        [MakerItem(id=k, title=v, note="") for k, v in personal if v],
    )


# ============================================================================ tailoring


def _places(c: Content) -> Iterable[tuple[str, str, Callable[[str], None] | None]]:
    """Each piece of text that tailoring sees: its id, the text, and how to change it (None:
    shown for context only). Name, contact and personal details aren't here at all."""

    def headline(new: str) -> None:
        c.headline = new

    def text(s: Section) -> Callable[[str], None]:
        return lambda new: setattr(s, "text", new)

    def words(s: Section) -> Callable[[str], None]:
        def change(new: str) -> None:
            split = new.split("·") if "·" in new else new.replace("،", ",").split(",")
            s.words = [w.strip() for w in split if w.strip()]

        return change

    def line(e: Entry, i: int) -> Callable[[str], None]:
        return lambda new: e.lines.__setitem__(i, new)

    if c.headline:
        yield "headline", c.headline, headline
    for s in c.sections:
        if s.id == "personal":
            continue
        yield s.id, s.title, None
        if s.text:
            yield f"{s.id}.text", s.text, text(s)
        if s.words:
            can = words(s) if s.id == "skills" else None
            yield f"{s.id}.words", SKILL_DOT.join(s.words), can
        for n, e in enumerate(s.entries):
            shown = SKILL_DOT.join(x for x in (e.title, e.org, e.dates) if x)
            yield f"{s.id}.{n}", shown, None
            for i, ln in enumerate(e.lines):
                yield f"{s.id}.{n}.{i}", ln, line(e, i)


def units(c: Content) -> list[Unit]:
    """The CV's text for tailoring. There's no fixed box to fit into, because the page is laid
    out again; the limit only keeps a line from becoming a paragraph."""
    return [
        Unit(
            id=uid,
            kind="pdf",
            text=norm(text),
            editable=change is not None,
            max_chars=len(text) + max(60, len(text) // 3),
        )
        for uid, text, change in _places(c)
    ]


def with_edits(c: Content, edits: dict[str, str]) -> Content:
    new = c.model_copy(deep=True)
    for uid, _, change in list(_places(new)):
        if change is not None and uid in edits:
            change(edits[uid])
    return new
