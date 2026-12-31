"""Improving the wording of a CV with AI: start, wait, review, and what may leave the server."""

import io
import json
import zipfile

import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.core.db import get_sessionmaker
from app.models import CVWording, Profile
from app.services import privacy
from app.services.cv_maker.wording import Review, Rewrite
from tests.conftest import auth, make_token
from tests.test_coach import drain
from tests.test_cv_maker import HERE, MAIL, maker, save, text_of  # noqa: F401 - maker is a fixture
from tests.test_privacy import leaks

pytestmark = pytest.mark.usefixtures("db_clean")
WORDING, SITES, SEEN = f"{HERE}/wording", f"{HERE}/websites", "2027-01-02"
SAID = "i was answering customers and solve problems"
BETTER = "Answered customers and solved their problems"
PROFILE = {
    "about": {"headline": "Support agent", "summary": "I like to help people every day at work"},
    "work": [
        {"title": "Agent", "company": "Nile Telecom", "details": SAID},
        {"title": "Waiter", "company": "Corniche", "details": "Call me on +20 100 000 0000"},
    ],
    "skills": {"skills": ["Excel", "Typing", "Customer care", "Shift planning", "English"]},
}


@pytest.fixture
def me(client):
    headers = auth(make_token(account_type="candidate", email=MAIL))
    assert client.patch("/api/me", json={"name": "Omar Test"}, headers=headers).is_success
    assert client.patch("/api/me/profile", json=PROFILE, headers=headers).is_success
    return headers


@pytest.fixture
def ai(llm):
    """Rewrites "summary" and the first job, in the order they are asked for."""

    def set_up(work=BETTER, summary="Support agent who likes helping people every day."):
        ids = [p["id"] for p in llm.parts]
        llm.json_by_schema[Rewrite] = {
            "parts": [
                {"id": i, "lines": [summary if i == "summary" else work], "question": "How many?"}
                for i in ids
            ]
        }
        llm.json_by_schema[Review] = {"parts": []}
        return llm

    llm.parts = []
    llm.set_up = set_up
    return llm


def look(client, me):
    return client.get(WORDING, headers=me).json()


def improve(client, me, ai, storage, **words):
    ai.parts = look(client, me)["parts"]
    ai.set_up(**words)
    res = client.post(WORDING, json={"cv_consent": SEEN}, headers=me)
    assert res.status_code == 202, res.text
    assert res.json()["status"] == "pending"
    drain(storage, ai)
    return look(client, me)


def by_state(out):
    return {p["title"]: p["state"] for p in out["parts"]}


def test_from_own_words_to_a_better_cv(client, me, ai, storage):
    before = look(client, me)
    assert before["status"] == "ready" and (before["used"], before["limit"]) == (0, 10)
    assert by_state(before) == {
        "Summary": "new",
        "Agent, Nile Telecom": "new",
        "Waiter, Corniche": "private",
    }
    out = improve(client, me, ai, storage)
    assert out["status"] == "ready" and out["used"] == 1
    job = out["parts"][1]
    assert (job["original"], job["improved"], job["state"]) == (SAID, BETTER, "improved")
    assert job["question"] == "How many?"

    # The CV has the better words, the profile keeps the person's own.
    text = text_of(client, me, storage, ai, save(client, me)["id"])
    assert BETTER in text and SAID not in text and "Call me on" in text
    assert client.get("/api/me/profile", headers=me).json()["work"][0]["details"] == SAID
    used = client.get("/api/me/coach/usage", headers=me).json()
    assert (used["improvements_used"], used["improvements_limit"]) == (1, 10)


def test_only_the_light_models_are_asked(client, me, ai, storage):
    improve(client, me, ai, storage)
    asked = [c["models"] for c in ai.json_calls if c["schema"] in (Rewrite, Review)]
    assert asked and all(m == get_settings().models_quick for m in asked)


def test_the_person_decides(client, me, ai, storage):
    job = improve(client, me, ai, storage)["parts"][1]["id"]

    def on_the_cv(**choice):
        res = client.patch(WORDING, json={"id": job, **choice}, headers=me)
        assert res.status_code == 200, res.text
        return text_of(client, me, storage, ai, save(client, me)["id"])

    assert SAID in on_the_cv(own=True)
    assert "Helped 9 callers" in on_the_cv(own=False, text="Helped 9 callers")
    assert BETTER in on_the_cv(own=False, text="")
    assert client.patch(WORDING, json={"id": "work:x", "own": True}, headers=me).status_code == 409


def test_changing_the_profile_brings_back_the_new_own_words(client, me, ai, storage):
    improve(client, me, ai, storage)
    assert client.post(WORDING, json={"cv_consent": SEEN}, headers=me).status_code == 409
    work = client.get("/api/me/profile", headers=me).json()["work"]
    work[0]["details"] = "sold phones to people"
    client.patch("/api/me/profile", json={"work": work}, headers=me)
    out = look(client, me)
    assert [p["state"] for p in out["parts"]] == ["improved", "new", "private"]
    assert "sold phones" in text_of(client, me, storage, ai, save(client, me)["id"])
    ai.json_calls.clear()
    improve(client, me, ai, storage, work="Sold phones to people")
    sent = next(c["prompt"] for c in ai.json_calls if c["schema"] is Rewrite)
    assert "sold phones" in sent and "help people" not in sent  # only what changed


def test_an_invention_never_reaches_the_cv(client, me, ai, storage):
    out = improve(client, me, ai, storage, work="Led 9 agents at Vodafone")
    assert out["parts"][1]["state"] == "kept" and out["parts"][1]["improved"] == ""
    text = text_of(client, me, storage, ai, save(client, me)["id"])
    assert SAID in text and "Vodafone" not in text


def test_when_the_ai_is_busy_the_person_goes_on_and_gives_up_free(client, me, ai, storage):
    ai.fail = True
    out = improve(client, me, ai, storage)
    assert out["status"] in ("pending", "processing") and out["waiting"]
    # A second press starts nothing new, and a CV can be made meanwhile.
    assert client.post(WORDING, json={"cv_consent": SEEN}, headers=me).status_code == 202
    assert look(client, me)["used"] == 1
    ai.fail = False
    assert save(client, me)["id"]
    from app.services import coach

    with get_sessionmaker()() as s, s.begin():
        user = s.scalar(select(CVWording.user_id))
        coach.fail_wording(s, {"user_id": str(user)}, "Try again later.")
    out = look(client, me)
    assert (out["status"], out["error"], out["used"]) == ("failed", "Try again later.", 0)


def test_the_monthly_limit(client, me, ai, storage, monkeypatch):
    monkeypatch.setattr(get_settings(), "quota_cv_wordings_per_month", 0)
    res = client.post(WORDING, json={"cv_consent": SEEN}, headers=me)
    assert res.status_code == 429 and "own words" in res.json()["detail"]
    assert look(client, me)["status"] == "ready"


def test_private_details_stay_here(client, me, ai, storage):
    improve(client, me, ai, storage)
    sent = "\n".join(c["prompt"] for c in ai.json_calls)
    assert SAID in sent
    assert leaks(sent, ["Omar Test", MAIL, "100 000 0000", "Call me on"]) == []


def test_my_data_and_clearing_the_profile(client, me, ai, storage):
    improve(client, me, ai, storage)
    z = zipfile.ZipFile(io.BytesIO(client.get("/api/me/export", headers=me).content))
    kept = json.loads(z.read("cv-wording.json"))
    assert BETTER in [p["improved"] for p in kept.values()]
    assert client.delete("/api/me/profile", headers=me).status_code == 204
    with get_sessionmaker()() as s:
        assert s.scalar(select(CVWording)) is None


def test_other_people_see_nothing_of_it(client, me, ai, storage):
    improve(client, me, ai, storage)
    other = auth(make_token(account_type="candidate", email="sara@example.com"))
    assert look(client, other)["parts"] == []
    assert client.get(WORDING, headers=auth(make_token(account_type="hr"))).status_code == 403
    assert client.get(WORDING).status_code == 401


# ------------------------------------------------------------------------------- websites

CV = """Omar Test
Accountant
Cairo, Egypt | omar@example.com | omartest.studio | linkedin.com/in/omar-test
https://www.omar-test.dev/work | github.com/omar-test | omartest.github.io

Experience
Built shop.example.com for Nile Foods"""


def test_websites_stay_only_when_agreed_and_social_links_never_do():
    hidden = privacy.Redactor(CV).text(CV)
    assert not any(x in hidden for x in ("omartest", "omar-test", "linkedin", "github"))
    shown = privacy.Redactor(CV, websites=True).text(CV)
    assert "omartest.studio" in shown and "https://www.omar-test.dev/work" in shown
    assert "omartest.github.io" in shown
    assert not any(x in shown for x in ("linkedin", "github.com", "omar@", "Omar Test"))


def test_agreeing_and_taking_it_back(client, me):
    assert look(client, me)["websites"] is None  # no website in the profile
    about = {**PROFILE["about"], "portfolio": "https://omartest.example"}
    client.patch("/api/me/profile", json={"about": about}, headers=me)
    assert look(client, me)["websites"] is False
    for agreed in (True, False):
        out = client.put(SITES, json={"agreed": agreed}, headers=me).json()
        assert out["websites"] is agreed


@pytest.mark.parametrize("version, agreed", [("2026-12-30", False), (SEEN, True)])
def test_joining_under_the_new_notice_includes_the_website(client, version, agreed):
    new = auth(make_token(account_type=None))
    body = {"account_type": "candidate", "cv_consent": version}
    assert client.post("/api/me/account-type", json=body, headers=new).is_success
    with get_sessionmaker()() as s:
        assert (s.scalar(select(Profile)).websites_agreed_at is not None) is agreed
