"""What a CV made from a profile says: only what's in the profile, and only what was chosen."""

import pytest

from app.schemas.cv_maker import Choices, Content
from app.schemas.profile import Personal, ProfilePatch
from app.services import cv_maker
from app.services.cv_maker.text import reads_rtl, runs
from tests.cv_people import KINDS, MAIL, NAMES, PERSONAL, person


def made(p: ProfilePatch, **choices) -> Content:
    c = Choices(**choices)
    return cv_maker.build(p, NAMES[c.lang], MAIL, c)


def words(c: Content) -> str:
    return c.model_dump_json()


def section(c: Content, sid: str):
    return next((s for s in c.sections if s.id == sid), None)


@pytest.mark.parametrize("lang", ["en", "ar"])
@pytest.mark.parametrize("kind", KINDS)
def test_everything_is_on_except_personal_details(lang, kind):
    p = person(lang, kind)
    p.wishes.salary, p.wishes.roles, p.wishes.visa = 43210, ["Zookeeper"], "Needs a permit"
    out = words(made(p, lang=lang))
    for text in (
        [p.about.headline, p.about.phone, p.about.city, MAIL]
        + [w.title for w in p.work]
        + [e.degree for e in p.education]
        + p.skills.skills
        + p.skills.languages
        + [x.name for x in [*p.projects, *p.skills.certificates]]
        + [x.title for x in p.achievements]
        + [ln for w in p.work for ln in w.details.split("\n")]
    ):
        assert text in out
    assert not any(x in out for x in ("43210", "Zookeeper", "permit"))
    if p.personal.nationality:
        assert p.personal.nationality not in out and "1996" not in out
    assert cv_maker.thin(made(p, lang=lang)) == []


def test_parts_items_and_contact_details_can_be_switched_off():
    p = person()
    gone = made(p, hide=["summary", "skills", "phone", "place", "links", "work:w0", "achievements"])
    out = words(gone)
    assert section(gone, "summary") is None and section(gone, "skills") is None
    assert "Nile Foods" not in out and "Delta Shipping" in out
    assert "Alexandria, Egypt" not in out and "+20" not in out and "linkedin" not in out
    assert NAMES["en"] in out and MAIL in out  # always there
    assert len(section(gone, "work").entries) == 2

    cert = "certificates:power bi data analyst"
    assert [e.title for e in section(made(p, hide=[cert]), "certificates").entries] == [
        "Certified Management Accountant, Part 1"
    ]
    # A part whose items are all off has no empty title left behind.
    assert section(made(p, hide=["work:w0", "work:w1", "work:w2"]), "work") is None


def test_personal_details_are_there_only_when_ticked_and_answered():
    p = person()
    assert section(made(p, personal=PERSONAL), "personal").words == [
        "Birth date: 18 Apr 1996",
        "Nationality: Egyptian",
        "Gender: Male",
        "Military service: Completed",
        "Marital status: Single",
        "Driving licence: Yes",
    ]
    assert section(made(p, personal=["licence"]), "personal").words == ["Driving licence: Yes"]
    p.personal = Personal(marital="prefer_not", licence="no", military="not_applicable")
    assert section(made(p, personal=PERSONAL), "personal") is None
    assert cv_maker.offer(p)[2] == []


@pytest.mark.parametrize(
    ("gender", "marital", "military"),
    [
        ("male", "متزوج", "أدّى الخدمة"),
        ("female", "متزوجة", "أدّت الخدمة"),
        ("", "متزوج / متزوجة", "تم أداء الخدمة"),
    ],
)
def test_arabic_personal_details_follow_the_persons_gender(gender, marital, military):
    p = person("ar")
    p.personal = Personal(gender=gender, marital="married", military="completed")
    assert section(made(p, lang="ar", personal=["military", "marital"]), "personal").words == [
        f"الخدمة العسكرية: {military}",
        f"الحالة الاجتماعية: {marital}",
    ]


def test_the_language_changes_titles_and_dates_and_never_the_persons_words():
    p = person("en")
    ar = made(p, lang="ar")
    assert section(ar, "work").title == "الخبرات العملية"
    first = section(ar, "work").entries[0]
    assert first.title == "Senior Accountant" and first.dates == "مارس 2022 – حتى الآن"
    en = section(made(p), "work").entries
    assert en[0].dates == "Mar 2022 – Present" and en[2].dates == "Jul 2018 – Dec 2018"
    assert en[2].org == "Corniche Office Supplies, Alexandria, Internship"


def test_what_is_missing_for_a_cv():
    assert cv_maker.thin(made(ProfilePatch())) == ["history", "more"]
    assert cv_maker.thin(cv_maker.build(person(), "", MAIL, Choices())) == ["name"]
    p = ProfilePatch.model_validate({"work": [{"title": "Cook", "company": "Cafe"}]})
    assert cv_maker.thin(made(p)) == ["more"]
    p = person("en", "short")
    assert cv_maker.thin(made(p)) == []
    assert "history" in cv_maker.thin(made(p, hide=["work", "education"]))


def test_what_the_profile_offers():
    contact, parts, personal = cv_maker.offer(person())
    assert [c.id for c in contact] == ["phone", "place", "links"]
    assert [p.id for p in parts] == [
        "summary",
        "work",
        "education",
        "skills",
        "certificates",
        "languages",
        "achievements",
    ]
    work = parts[1].items
    assert work[0].id == "work:w0" and work[0].title == "Senior Accountant"
    assert work[0].note == "Nile Foods, Alexandria · Mar 2022 – Present"
    assert [x.id for x in personal] == PERSONAL
    assert cv_maker.offer(ProfilePatch()) == ([], [], [])


def test_tailoring_sees_the_words_and_not_who_the_person_is():
    p = person()
    c = made(p, personal=PERSONAL)
    units = {u.id: u for u in cv_maker.units(c)}
    seen = "\n".join(u.text for u in units.values())
    assert not any(x in seen for x in (NAMES["en"], MAIL, "+20", "linkedin", "1996", "Egyptian"))
    can = {uid for uid, u in units.items() if u.editable}
    assert {"headline", "summary.text", "skills.words", "work.0.0"} <= can
    # Employers, titles, dates, certificates and languages are never up for rewording.
    assert not can & {"work", "work.0", "education.0", "certificates.0", "languages.words"}

    edits = {
        "work.0.1": "Found a stock error worth EGP 1.2 million & fixed it",
        "skills.words": "Excel · SAP, Power BI · VAT returns",
        "work.0": "CEO",
    }
    new = cv_maker.with_edits(c, edits)
    assert section(new, "work").entries[0].lines[1] == edits["work.0.1"]
    assert section(new, "skills").words == ["Excel", "SAP, Power BI", "VAT returns"]
    assert section(new, "work").entries[0].title == "Senior Accountant"
    assert section(c, "work").entries[0].lines[1] != edits["work.0.1"]  # the original is kept


def test_a_line_reads_the_way_its_own_words_do():
    english, arabic = "Closes the books on time.", "أغلق الحسابات في موعدها."
    assert not reads_rtl(english, True) and reads_rtl(arabic, False)
    assert reads_rtl("مهندس Backend Engineer", True) and reads_rtl("2019 – 2022", True)
    assert reads_rtl("Nile Foods, Cairo، تدريب", True, joined=True)
    assert not reads_rtl("Nile Foods, Cairo", True, joined=True)
    # An Arabic comma never ends up in the Latin font, which hasn't got one.
    assert ("R", "،") in [(d, t.strip()) for d, t in runs("Cairo، Egypt", True)]


def test_commas_match_the_words_around_them():
    p = ProfilePatch.model_validate({"about": {"city": "Cairo", "country": "Egypt"}})
    assert made(p, lang="ar").contact[1].text == "Cairo, Egypt"
    p = ProfilePatch.model_validate({"about": {"city": "القاهرة", "country": "مصر"}})
    assert made(p, lang="en").contact[1].text == "القاهرة، مصر"
