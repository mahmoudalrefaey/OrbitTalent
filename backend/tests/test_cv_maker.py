"""Making a CV from the profile: preview, download, save, then checking and tailoring it.

Where LaTeX is installed these use it; elsewhere a plain PDF with the same words stands in."""

import base64
import io
import zipfile
from urllib.parse import unquote

import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.core.db import get_sessionmaker
from app.models import CVDocument, QuotaCounter
from app.services import cv_maker
from app.services.coach import CoachReview
from app.services.criteria import _Extracted
from app.services.cv_maker import render
from app.services.tailoring.llm import TailorPlan
from tests.conftest import auth, make_token
from tests.cv_people import MAIL, NAMES, PERSONAL, person
from tests.cvfiles import make_pdf
from tests.test_coach import EXTRACTED, JD, REVIEW, drain, upload_cv
from tests.test_privacy import leaks

pytestmark = pytest.mark.usefixtures("db_clean")
HERE = "/api/me/cv-maker"


def plain(design, colour, content) -> render.Result:
    lines = [content.name, content.headline, " | ".join(c.text for c in content.contact)]
    for s in content.sections:
        lines += [
            s.title,
            *([s.text] if s.text else []),
            *([" · ".join(s.words)] if s.words else []),
        ]
        for e in s.entries:
            lines += [e.title, f"{e.org} {e.dates}", *e.lines]
    return render.Result(make_pdf([x for x in lines if x.strip()]), 1, ())


@pytest.fixture(autouse=True)
def maker(monkeypatch):
    if render.xelatex() is None:
        monkeypatch.setattr(cv_maker, "make", plain)


@pytest.fixture
def me(client):
    return someone(client, "Omar Test", person())


@pytest.fixture
def coach_llm(llm):
    llm.json_by_schema[_Extracted] = EXTRACTED
    llm.json_by_schema[CoachReview] = REVIEW
    return llm


def someone(client, name, profile, email=MAIL):
    headers = auth(make_token(account_type="candidate", email=email))
    assert client.patch("/api/me", json={"name": name}, headers=headers).is_success
    body = profile.model_dump(exclude_defaults=True)
    res = client.patch("/api/me/profile", json=body, headers=headers)
    assert res.status_code == 200, res.text
    return headers


def save(client, me, **choices) -> dict:
    res = client.post("/api/me/cvs/made", json=choices, headers=me)
    assert res.status_code == 201, res.text
    return res.json()


def text_of(client, me, storage, llm, cv_id: int) -> str:
    drain(storage, llm)
    cv = client.get(f"/api/me/cvs/{cv_id}", headers=me).json()
    assert cv["parse_status"] == "parsed", cv["parse_error"]
    return " ".join(cv["text"].split())


# ----------------------------------------------------------------------------- choosing


def test_what_i_can_choose_from(client, me):
    out = client.get(HERE, headers=me).json()
    assert out["missing"] == [] and out["choices"] == {
        "design": "modern",
        "colour": "navy",
        "lang": "en",
        "hide": [],
        "personal": [],
    }
    assert [x["title"] for x in out["parts"][1]["items"]] == [
        "Senior Accountant",
        "Accountant",
        "Accounting Trainee",
    ]
    assert [x["id"] for x in out["personal"]] == PERSONAL


def test_a_profile_in_arabic_starts_with_an_arabic_cv(client):
    him = someone(client, "عمر تست", person("ar"))
    assert client.get(HERE, headers=him).json()["choices"]["lang"] == "ar"


def test_an_empty_profile_says_what_to_add_and_makes_nothing(client, storage):
    new = auth(make_token(account_type="candidate"))
    assert client.get(HERE, headers=new).json()["missing"] == ["name", "history", "more"]
    for path in (f"{HERE}/preview", f"{HERE}/file", "/api/me/cvs/made"):
        res = client.post(path, json={}, headers=new)
        assert res.status_code == 409 and "isn't enough" in res.json()["detail"]
    assert storage.objects == {}


def test_preview_and_download(client, me):
    res = client.post(f"{HERE}/preview", json={"design": "tech"}, headers=me)
    assert res.status_code == 200, res.text
    out = res.json()
    assert out["page_count"] == len(out["pages"]) == 1 and out["left_out"] == []
    assert base64.b64decode(out["pages"][0]).startswith(b"\x89PNG")
    res = client.post(f"{HERE}/file", json={"design": "tech"}, headers=me)
    assert res.content.startswith(b"%PDF") and res.headers["content-type"] == "application/pdf"
    assert 'filename="Omar Test - CV.pdf"' in res.headers["content-disposition"]


def test_a_name_in_arabic_downloads_too(client):
    him = someone(client, "عمر تست", person())
    res = client.post(f"{HERE}/file", json={}, headers=him)
    assert res.status_code == 200 and res.content.startswith(b"%PDF")
    assert "عمر تست - CV.pdf" in unquote(res.headers["content-disposition"])


@pytest.mark.parametrize(
    "bad",
    [
        {"design": "../base"},
        {"colour": "FF0000"},
        {"lang": "fr"},
        {"hide": ["\\input"]},
        {"personal": ["salary"]},
    ],
)
def test_other_choices_are_refused(client, me, bad):
    assert client.post(f"{HERE}/preview", json=bad, headers=me).status_code == 422


def test_only_job_seekers_and_only_when_signed_in(client):
    assert client.get(HERE).status_code == 401
    assert client.get(HERE, headers=auth(make_token(account_type="hr"))).status_code == 403


def test_the_daily_limit_counts_only_new_cvs(client, me, monkeypatch):
    monkeypatch.setattr(get_settings(), "quota_cv_maker_per_day", 2)
    for choices in ({"colour": "plum"}, {"colour": "plum"}, {"colour": "coral"}):
        assert client.post(f"{HERE}/preview", json=choices, headers=me).status_code == 200
    res = client.post(f"{HERE}/preview", json={"colour": "black"}, headers=me)
    assert res.status_code == 429 and "tomorrow" in res.json()["detail"]
    # No AI is used, so the monthly numbers don't move.
    used = client.get("/api/me/coach/usage", headers=me).json()
    assert used["assessments_used"] == used["tailorings_used"] == 0


def test_a_cv_that_cannot_be_made_costs_nothing_and_says_why(client, me, monkeypatch, storage):
    def stuck(*_):
        raise cv_maker.CannotMake("Making this CV took too long.")

    monkeypatch.setattr(cv_maker, "make", stuck)
    res = client.post("/api/me/cvs/made", json={"colour": "green"}, headers=me)
    assert res.status_code == 503 and res.json()["detail"] == "Making this CV took too long."
    assert storage.objects == {}
    with get_sessionmaker()() as s:
        used = select(QuotaCounter.used).where(QuotaCounter.metric == "cv_maker")
        assert not s.scalar(used)


# ----------------------------------------------------------------------------- saving


def test_a_saved_cv_joins_my_cvs_and_stays_as_it_is(client, me, storage, coach_llm):
    cv = save(client, me, design="classic", colour="green", hide=["work:w2"])
    assert cv["label"] == "Classic CV" and cv["filename"] == "Omar Test - CV.pdf"
    assert cv["made"]["design"] == "classic" and "content" not in cv["made"]
    text = text_of(client, me, storage, coach_llm, cv["id"])
    assert "Senior Accountant" in text and "Trainee" not in text and "Egyptian" not in text

    empty = {"work": [], "about": {"headline": "Baker"}}
    assert client.patch("/api/me/profile", json=empty, headers=me).is_success
    assert "Senior Accountant" in text_of(client, me, storage, coach_llm, cv["id"])

    # "Make a new version" opens with the same choices.
    again = client.get(f"{HERE}?cv_id={cv['id']}", headers=me).json()["choices"]
    assert again == cv["made"] and again["hide"] == ["work:w2"]
    assert client.get("/api/me/guide", headers=me).json()["cv"] is True


def test_uploaded_cvs_have_no_choices(client, me):
    cv = upload_cv(client, me).json()
    assert cv["made"] is None
    assert client.get(f"{HERE}?cv_id={cv['id']}", headers=me).json()["choices"]["hide"] == []


def test_it_counts_as_one_of_my_cvs(client, me, monkeypatch):
    monkeypatch.setattr(get_settings(), "coach_max_cvs", 1)
    save(client, me)
    res = client.post("/api/me/cvs/made", json={}, headers=me)
    assert res.status_code == 409 and "Delete one" in res.json()["detail"]


def test_nobody_reaches_another_persons_profile_or_choices(client, me):
    cv = save(client, me)
    other = someone(client, "Sara Else", person("en", "short"), "sara@example.com")
    assert client.get(f"{HERE}?cv_id={cv['id']}", headers=other).status_code == 404
    # Someone else's item ids and extra fields change nothing: it's still Sara's own profile.
    body = {"hide": ["work:w0"], "user_id": "x", "name": "Omar Test", "content": {}}
    theirs = save(client, other, **body)
    assert theirs["filename"] == "Sara Else - CV.pdf"
    with get_sessionmaker()() as s:
        doc = s.get(CVDocument, theirs["id"])
        assert "Nile Foods" not in str(doc.made) and "Sara Else" in str(doc.made)


def test_my_data_and_deleting(client, me, storage, coach_llm):
    cv = save(client, me, personal=["birth"])
    z = zipfile.ZipFile(io.BytesIO(client.get("/api/me/export", headers=me).content))
    assert "18 Apr 1996" in z.read("cvs.json").decode()
    assert any(n.startswith(f"cvs/{cv['id']}-Omar Test") for n in z.namelist())
    assert client.delete(f"/api/me/cvs/{cv['id']}", headers=me).status_code == 204
    drain(storage, coach_llm)
    assert storage.objects == {}


# ----------------------------------------------------------------------------- the AI


@pytest.mark.parametrize("lang, wrote", [("ar", "en"), ("en", "ar"), ("ar", "ar")])
def test_private_details_stay_here_in_any_language(client, storage, coach_llm, lang, wrote):
    me = someone(client, NAMES[wrote], person(wrote))
    cv = save(client, me, lang=lang, personal=PERSONAL)
    body = {"cv_id": cv["id"], "job_title": "Accountant", "jd_text": JD}
    assert client.post("/api/me/assessments", json=body, headers=me).is_success
    text = text_of(client, me, storage, coach_llm, cv["id"])
    facts = client.get("/api/me/cv-maker", headers=me).json()["personal"]
    private = [NAMES[wrote], MAIL, "100 000 0000", "omar-test", "omartest", "1996"]
    assert [x for x in private if x not in text] == []  # they are on the CV itself
    sent = "\n".join([c["prompt"] for c in coach_llm.json_calls] + coach_llm.embedded)
    nationality = next(f["title"] for f in facts if f["id"] == "nationality")
    assert leaks(sent, [*private, nationality]) == []
    assert ("Nile Foods" if wrote == "en" else "نايل فودز") in sent


def test_checking_and_tailoring_a_made_cv(client, me, storage, coach_llm):
    cv = save(client, me, design="executive", personal=PERSONAL)
    res = client.post(
        "/api/me/assessments",
        json={"cv_id": cv["id"], "job_title": "Accountant", "jd_text": JD},
        headers=me,
    )
    drain(storage, coach_llm)
    aid = res.json()["id"]
    check = client.get(f"/api/me/assessments/{aid}", headers=me).json()
    assert check["status"] == "done", check["error"]

    better = "Fixed a stock error worth EGP 1.2 million that others had missed"
    coach_llm.json_by_schema[TailorPlan] = {
        "edits": [
            {"span_id": sid, "new_text": new, "reason": "Clearer.", "requirement": "Accuracy"}
            for sid, new in (
                ("work.0.1", better),
                ("skills.words", "Excel · SAP · Power BI · VAT returns"),
                ("work.0.0", "Closes the accounts for 99 branches"),
                ("work.0", "Chief Accountant"),
            )
        ]
    }
    assert client.post(f"/api/me/assessments/{aid}/tailor", headers=me).status_code == 202
    drain(storage, coach_llm)
    t = client.get(f"/api/me/assessments/{aid}/tailored", headers=me).json()
    assert t["status"] == "ready", t["error"]
    # A made-up number is blocked, and a job title can't be touched at all.
    assert [e["status"] for e in t["edits"]] == ["proposed", "proposed", "blocked"]

    sent = "\n".join([c["prompt"] for c in coach_llm.json_calls] + coach_llm.embedded)
    private = ("Omar", MAIL, "100 000 0000", "omar-test", "omartest", "18 Apr", "1996")
    assert leaks(sent, (*private, "Egyptian", "Single", "Gender: Male", "Completed")) == []
    assert "Nile Foods" in sent

    for e in t["edits"][:2]:
        url = f"/api/me/tailored/{t['id']}/edits/{e['id']}"
        assert client.patch(url, json={"action": "accept"}, headers=me).status_code == 200
    own = {"action": "edit", "text": "Closes the accounts for 14 branches in four days"}
    url = f"/api/me/tailored/{t['id']}/edits/{t['edits'][2]['id']}"
    assert client.patch(url, json=own, headers=me).status_code == 200

    for version in ("original", "tailored"):
        seen = client.get(f"/api/me/tailored/{t['id']}/preview?version={version}", headers=me)
        assert {h["edit_id"] for h in seen.json()["highlights"]} == {"e1", "e2", "e3"}, version
    file = client.get(f"/api/me/tailored/{t['id']}/export", headers=me)
    assert file.status_code == 200 and file.content.startswith(b"%PDF")

    res = client.post(f"/api/me/tailored/{t['id']}/reassess", headers=me)
    assert res.status_code == 202, res.text
    text = text_of(client, me, storage, coach_llm, res.json()["cv_document_id"])
    assert better in text and "Excel · SAP · Power BI · VAT returns" in text
    assert own["text"] in text and "Senior Accountant" in text and "Nile Foods" in text
    # The new version can be tailored again, so it keeps its own words too.
    new = client.get(f"/api/me/cvs/{res.json()['cv_document_id']}", headers=me).json()
    assert new["made"] == cv["made"] and new["derived_from_id"] == cv["id"]
    with get_sessionmaker()() as s:
        assert better in str(s.get(CVDocument, new["id"]).made)
