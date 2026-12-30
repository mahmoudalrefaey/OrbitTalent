"""A job seeker's private profile: saving it, filling it from a CV, and using it in tailoring."""

import io
import json
import uuid
import zipfile
from datetime import UTC, datetime

import pytest
from sqlalchemy import func, select

from app.core.db import get_sessionmaker
from app.models import CandidateProfile, Profile, ProfileFill
from app.services import privacy
from app.services.candidate_profile import Draft, own_words
from app.services.tailoring import spans
from app.services.tailoring.llm import TailorPlan
from tests.conftest import auth, emailed_code, make_token
from tests.cvfiles import make_pdf
from tests.privacy_samples import SAMPLES
from tests.test_coach import (  # noqa: F401
    PIPELINES,
    SUMMARY,
    assessed,
    coach_llm,
    drain,
    upload_cv,
)
from tests.test_privacy import leaks
from tests.test_privacy_ai import DOCX, docx_of, sent

pytestmark = pytest.mark.usefixtures("db_clean")

VERSION = "2026-12-30"
CVS = {s.id: s for s in SAMPLES}
WORK = {
    "title": "Platform Engineer",
    "company": "Gamma Ltd",
    "start": "2016",
    "end": "2019",
    "details": "Ran 45 Terraform modules for Gamma.",
}
WISHES = {
    "roles": ["Backend Engineer"],
    "places": ["Dubai"],
    "ways": ["remote", "hybrid"],
    "relocate": "yes",
    "start": "In 2 months",
    "salary": 98765,
    "currency": "EGP",
    "visa": "Needs sponsorship xyzvisa",
}
# What a good AI answer looks like for cvfiles.CV_LINES, plus things the CV never says.
DRAFT = {
    "headline": "Astronaut",
    "summary": "Backend engineer with 6 years of Python and PostgreSQL experience building APIs.",
    "work": [
        {
            "title": "senior engineer",
            "company": "Acme GmbH",
            "start": "2021",
            "end": "2025",
            "details": "Built FastAPI services handling 2M requests a day; led migration to "
            "Kubernetes.\nManaged 50 people.",
        },
        {"title": "CEO", "company": "Initech", "start": "", "end": "", "details": ""},
        {"title": "Engineer", "company": "Beta AG", "start": "2018", "end": "2021", "details": ""},
    ],
    "education": [
        {
            "degree": "BSc Computer Science",
            "school": "TU Berlin",
            "start": "",
            "end": "2019",
            "details": "",
        }
    ],
    "skills": ["Python", "Docker", "Cobol", "python"],
    "languages": ["Klingon"],
    "certificates": [],
    "projects": [],
}


@pytest.fixture
def me():
    return auth(make_token(account_type="candidate", user_metadata={"name": "Jane Doe"}))


def fill(client, me, storage, llm, *, data=None, name="cv.pdf", mime="application/pdf", draft=None):
    llm.json_by_schema[Draft] = draft or DRAFT
    cv = upload_cv(client, me, data, name, mime).json()["id"]
    body = {"cv_id": cv, "cv_consent": VERSION}
    res = client.post("/api/me/profile/fill", json=body, headers=me)
    assert res.status_code == 202, res.text
    drain(storage, llm)
    return cv, client.get("/api/me/profile", headers=me).json()


# ------------------------------------------------------------------------------- saving


def test_starts_empty_and_saves_one_section_at_a_time(client, me):
    p = client.get("/api/me/profile", headers=me).json()
    assert p["work"] == [] and p["about"]["headline"] == "" and p["fill"] is None

    res = client.patch("/api/me/profile", json={"work": [WORK]}, headers=me)
    assert res.status_code == 200, res.text
    client.patch("/api/me/profile", json={"wishes": WISHES}, headers=me)
    client.patch("/api/me/profile", json={"skills": {"skills": [" Go ", "go", ""]}}, headers=me)
    p = client.get("/api/me/profile", headers=me).json()
    assert {k: p["work"][0][k] for k in WORK} == WORK and p["work"][0]["id"]
    assert {k: p["wishes"][k] for k in WISHES} == WISHES
    assert p["skills"]["skills"] == ["Go"]


@pytest.mark.parametrize(
    "body",
    [
        {"about": {"links": ["javascript:alert(1)"]}},
        {"about": {"links": ["https://ok.example"] * 20}},
        {"about": {"summary": "x" * 5000}},
        {"work": [{"title": "", "company": " "}]},
        {"work": [WORK] * 60},
        {"wishes": {"salary": -1}},
        {"wishes": {"ways": ["on the moon"]}},
        {"work": None},
    ],
)
def test_bad_details_are_refused(client, me, body):
    assert client.patch("/api/me/profile", json=body, headers=me).status_code == 422


def test_links_get_https(client, me):
    res = client.patch("/api/me/profile", json={"about": {"links": ["github.com/x"]}}, headers=me)
    assert res.json()["about"]["links"] == ["https://github.com/x"]


def test_nobody_else_can_see_it_and_clearing_removes_it(client, me):
    client.patch("/api/me/profile", json={"work": [WORK]}, headers=me)
    other = auth(make_token(account_type="candidate"))
    assert client.get("/api/me/profile", headers=other).json()["work"] == []
    assert client.delete("/api/me/profile", headers=other).status_code == 204
    hr = auth(make_token(account_type="hr"))
    assert client.get("/api/me/profile", headers=hr).status_code == 403
    assert client.get("/api/me/profile", headers=me).json()["work"] != []
    assert client.delete("/api/me/profile", headers=me).status_code == 204
    assert client.get("/api/me/profile", headers=me).json()["work"] == []


def test_deleting_the_account_removes_it_and_the_download_has_it(client, storage, llm):
    uid = uuid.uuid4()
    me = auth(make_token(uid, account_type="candidate", amr=emailed_code()))
    fill(client, me, storage, llm)
    client.patch("/api/me/profile", json={"work": [WORK], "wishes": WISHES}, headers=me)
    z = zipfile.ZipFile(io.BytesIO(client.get("/api/me/export", headers=me).content))
    saved = json.loads(z.read("profile.json"))
    assert saved["work"][0]["company"] == "Gamma Ltd" and saved["wishes"]["salary"] == 98765
    assert client.delete("/api/me/account", headers=me).status_code == 204
    with get_sessionmaker()() as s:
        for table in (CandidateProfile, ProfileFill):
            assert s.scalar(select(func.count()).select_from(table)) == 0


# ------------------------------------------------------------------------------- filling


def test_filling_suggests_only_what_the_cv_says_and_saves_nothing(client, me, storage, llm):
    _cv, p = fill(client, me, storage, llm)
    f = p["fill"]
    assert f["status"] == "ready", f["error"]
    s = f["suggested"]
    assert s["about"]["headline"] == "" and s["about"]["summary"] == SUMMARY
    first, second = s["work"]
    assert (first["title"], first["company"]) == ("Senior Engineer", "Acme GmbH")
    assert (first["start"], first["end"]) == ("2021", "2025")
    assert first["details"].startswith("Built FastAPI") and "50 people" not in first["details"]
    assert (second["company"], second["start"], second["end"]) == ("Beta AG", "", "2021")
    assert s["education"][0]["school"] == "TU Berlin"
    assert s["skills"]["skills"] == ["Python", "Docker"] and s["skills"]["languages"] == []
    assert p["work"] == [] and p["skills"]["skills"] == []


def test_contact_details_come_from_our_own_rules(client, me, storage, llm):
    sample = CVS["english_classic"]
    _cv, p = fill(client, me, storage, llm, data=docx_of(sample), name="cv.docx", mime=DOCX)
    about = p["fill"]["suggested"]["about"]
    assert about["phone"] == "+20 101 234 5678"  # not the referee's
    assert (about["city"], about["country"]) == ("Cairo", "Egypt")
    assert about["links"] == [
        "https://linkedin.com/in/nadia-mansour-91",
        "https://github.com/nmansour91",
    ]


@pytest.mark.parametrize("sample_id", ["english_classic", "arabic", "personal_details_block"])
def test_filling_sends_no_private_details(client, me, storage, llm, sample_id):
    s = CVS[sample_id]
    fill(client, me, storage, llm, data=docx_of(s), name="cv.docx", mime=DOCX)
    assert len(llm.json_calls) == 1
    assert leaks(sent(llm), s.hidden) == []


def test_the_persons_own_line_comes_back_as_they_wrote_it(client, me, storage, llm):
    draft = {
        **DRAFT,
        "summary": "[name] is a backend engineer with 7 years of Python and PostgreSQL experience.",
    }
    s = CVS["english_classic"]
    _cv, p = fill(client, me, storage, llm, data=docx_of(s), name="cv.docx", mime=DOCX, draft=draft)
    assert p["fill"]["suggested"]["about"]["summary"].startswith("Nadia is a backend engineer")
    assert "[name]" not in json.dumps(p)


def test_accepting_adds_only_what_was_chosen_and_finishes(client, me, storage, llm):
    client.patch("/api/me/profile", json={"work": [WORK]}, headers=me)
    _cv, p = fill(client, me, storage, llm)
    s = p["fill"]["suggested"]
    chosen = {
        "about": {"summary": "My own words."},
        "work": [{**s["work"][0], "title": "Lead"}],
        "skills": {"skills": ["Python"]},
    }
    res = client.post("/api/me/profile/fill/accept", json=chosen, headers=me)
    assert res.status_code == 200, res.text
    p = res.json()
    assert [w["company"] for w in p["work"]] == ["Acme GmbH", "Gamma Ltd"]  # newest first
    assert p["work"][0]["title"] == "Lead"
    assert len({w["id"] for w in p["work"]}) == 2
    assert p["about"]["summary"] == "My own words." and p["skills"]["skills"] == ["Python"]
    assert p["fill"] is None
    # A second press finds nothing left to accept, so nothing is added twice.
    assert client.post("/api/me/profile/fill/accept", json=chosen, headers=me).status_code == 409


def test_filling_again_marks_what_is_already_there(client, me, storage, llm):
    _cv, p = fill(client, me, storage, llm)
    s = p["fill"]["suggested"]
    client.post(
        "/api/me/profile/fill/accept",
        json={"work": [s["work"][0]], "skills": {"skills": ["Python"]}},
        headers=me,
    )
    _cv, p = fill(client, me, storage, llm)
    s = p["fill"]["suggested"]
    assert [w["already"] for w in s["work"]] == [True, False]
    assert s["skills"]["skills"] == ["Docker"]


def test_discarding_and_deleting_the_cv_both_drop_suggestions(client, me, storage, llm):
    fill(client, me, storage, llm)
    assert client.delete("/api/me/profile/fill", headers=me).status_code == 204
    assert client.get("/api/me/profile", headers=me).json()["fill"] is None
    cv, p = fill(client, me, storage, llm)
    client.post(
        "/api/me/profile/fill/accept", json={"work": p["fill"]["suggested"]["work"]}, headers=me
    )
    client.post("/api/me/profile/fill", json={"cv_id": cv, "cv_consent": VERSION}, headers=me)
    client.delete(f"/api/me/cvs/{cv}", headers=me)
    p = client.get("/api/me/profile", headers=me).json()
    assert p["fill"] is None and len(p["work"]) == 2  # what they confirmed stays


def test_filling_needs_your_own_cv_and_your_agreement(client, me):
    other = auth(make_token(account_type="candidate"))
    theirs = upload_cv(client, other).json()["id"]
    body = {"cv_id": theirs, "cv_consent": VERSION}
    assert client.post("/api/me/profile/fill", json=body, headers=me).status_code == 404
    mine = upload_cv(client, me).json()["id"]
    assert client.post("/api/me/profile/fill", json={"cv_id": mine}, headers=me).status_code == 422


def test_the_newer_agreement_is_saved(client):
    uid = uuid.uuid4()
    client.post(
        "/api/me/account-type",
        json={"account_type": "candidate", "cv_consent": "2026-12-29"},
        headers=auth(make_token(uid, account_type=None)),
    )
    me = auth(make_token(uid, account_type="candidate"))
    cv = upload_cv(client, me).json()["id"]
    before = datetime.now(UTC)
    for version in (VERSION, "2026-12-01"):
        body = {"cv_id": cv, "cv_consent": version}
        assert client.post("/api/me/profile/fill", json=body, headers=me).status_code == 202
    with get_sessionmaker()() as s:
        p = s.get(Profile, uid)
        assert p.cv_consent_version == VERSION and p.cv_consent_at >= before


def test_a_cv_we_cant_read_says_so(client, me, storage, llm):
    _cv, p = fill(client, me, storage, llm, data=make_pdf([" "]))
    assert p["fill"]["status"] == "failed" and p["fill"]["error"]


def test_a_busy_ai_shows_as_waiting(client, me, storage, llm):
    llm.fail = True
    _cv, p = fill(client, me, storage, llm)
    assert p["fill"]["status"] == "processing" and p["fill"]["waiting"]["reason"] == "ai_busy"


@pytest.mark.parametrize(
    ("said", "found"),
    [
        ("python and C++", "Python\nand  C++"),
        ("C", None),  # only C++ is there
        ("Pyth", None),
        ("[name] led it", "Sam Lee led it"),
        ("[email]", None),
        ("", None),
        (".NET", ".NET"),
        ("[name] likes tea.", None),
        ("Thanks to [name]", "Thanks to Omar Adel"),
    ],
)
def test_own_words(said, found):
    got = own_words(
        said, "Uses Python\nand  C++ daily. Sam Lee led it. .NET too. Thanks to Omar Adel, again"
    )
    assert got == (found and " ".join(found.split()))


# ------------------------------------------------------------------------------- tailoring


def tailor(client, me, storage, llm, new_text, facts, original=PIPELINES):
    data = make_pdf()
    _cv, aid = assessed(client, me, storage, llm, data)
    unit = next(u for u in spans.units_for(data, "pdf") if u.text == original)
    llm.json_by_schema[TailorPlan] = {
        "edits": [
            {
                "span_id": unit.id,
                "new_text": new_text,
                "reason": "r",
                "requirement": "Terraform",
                "facts": facts,
            }
        ]
    }
    llm.json_calls.clear()
    client.post(f"/api/me/assessments/{aid}/tailor", headers=me)
    drain(storage, llm)
    return client.get(f"/api/me/assessments/{aid}/tailored", headers=me).json()


USES = "Maintained Django apps and 45 Terraform modules in Python."


def test_tailoring_may_use_a_confirmed_fact_it_names(client, me, storage, coach_llm):  # noqa: F811
    client.patch("/api/me/profile", json={"work": [WORK], "wishes": WISHES}, headers=me)
    t = tailor(client, me, storage, coach_llm, USES, ["P1"])
    edit = t["edits"][0]
    assert edit["status"] == "proposed", edit["problems"]
    assert edit["from_profile"] == ["Platform Engineer, Gamma Ltd"]
    base = f"/api/me/tailored/{t['id']}/edits/{edit['id']}"
    client.patch(base, json={"action": "edit", "text": "Kept 45 Terraform modules."}, headers=me)
    again = client.patch(base, json={"action": "reset"}, headers=me).json()["edits"][0]
    assert again["status"] == "proposed" and again["text"] == USES


@pytest.mark.parametrize("facts", [[], ["P2"], ["P9", "nonsense"]])
def test_a_fact_must_be_named_to_be_used(client, me, storage, coach_llm, facts):  # noqa: F811
    skills = {"skills": ["Go"]}
    client.patch("/api/me/profile", json={"work": [WORK], "skills": skills}, headers=me)
    edit = tailor(client, me, storage, coach_llm, USES, facts)["edits"][0]
    assert edit["status"] == "blocked"
    assert any("Terraform" in p for p in edit["problems"])
    assert any("45" in p for p in edit["problems"])


def test_unconfirmed_suggestions_are_never_used(client, me, storage, coach_llm):  # noqa: F811
    draft = {**DRAFT, "certificates": ["Kubernetes"]}
    fill(client, me, storage, coach_llm, draft=draft)
    coach_llm.json_calls.clear()
    tailor(client, me, storage, coach_llm, USES, ["P1"])
    assert "<profile_facts>" not in coach_llm.json_calls[-1]["prompt"]


def test_tailoring_never_sends_contact_details_or_job_wishes(client, storage, coach_llm):  # noqa: F811
    me = auth(make_token(account_type="candidate", user_metadata={"name": "Omnia Zaher"}))
    about = {
        "headline": "Reach me",
        "phone": "+20 100 777 8899",
        "links": ["https://linkedin.com/in/omniaz"],
        "portfolio": "https://omniaz.example",
        "city": "Giza",
    }
    work = {
        **WORK,
        "details": "Omnia Zaher ran it. Call +20 100 777 8899 or o.zaher@mail.example.\n"
        "References\nDate of birth: 3 May 1990\nShipped 45 modules.",
    }
    body = {"about": about, "work": [work], "wishes": WISHES, "skills": {"skills": ["Go"]}}
    assert client.patch("/api/me/profile", json=body, headers=me).status_code == 200
    tailor(client, me, storage, coach_llm, USES, ["P1"])
    prompt = coach_llm.json_calls[-1]["prompt"]
    assert "Gamma Ltd" in prompt and "P2" in prompt
    private = ("Omnia", "Zaher", "777 8899", "omniaz", "mail.example", "1990", "98765", "xyzvisa")
    assert leaks(prompt, (*private, "Dubai", "In 2 months")) == []


def test_typed_facts_keep_their_order_for_a_cv_stored_backwards():
    line = "مهندس برمجيات في شركة النيل"
    cv = "\n".join(
        ln[::-1] for ln in ["منى علي", "الخبرة", line, "قاد فريقا من المهندسين في القاهرة"]
    )
    redactor = privacy.Redactor(cv, "cv.pdf")
    assert redactor.typed(line) == line
