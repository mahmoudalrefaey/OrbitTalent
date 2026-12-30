"""Step 2 of joining (the details every job seeker gives) and the guide on their Home page."""

import json
import uuid
from datetime import date

import pytest
from sqlalchemy import text

from app.core.db import get_sessionmaker
from app.models import Assessment, CandidateProfile, CVDocument, Profile
from tests.conftest import auth, make_token
from tests.test_candidate_profile import WORK, tailor
from tests.test_coach import assessed, coach_llm, upload_cv  # noqa: F401
from tests.test_profile_details import patch
from tests.test_profile_sharing import public, share
from tests.test_settings import unzip

pytestmark = pytest.mark.usefixtures("db_clean")

ME = "/api/me"
URL = f"{ME}/about-you"
GUIDE = f"{ME}/guide"
PROFILE = f"{ME}/profile"
SEEN = "2026-12-30"
YOU = {"birth": "1997-05-04", "gender": "male", "nationality": "Egypt"}
WHERE = {"country": "Egypt", "city": "Cairo", "phone": "+20 100 555 0101"}


@pytest.fixture
def uid():
    return uuid.uuid4()


@pytest.fixture
def me(uid):
    return auth(make_token(uid, account_type="candidate"))


@pytest.fixture
def hr():
    return auth(make_token(account_type="hr"))


def answer(client, me, **body):
    return client.put(URL, json={"cv_consent": SEEN, **body}, headers=me)


def status(client, me):
    return client.get(ME, headers=me).json()


def test_a_new_job_seeker_must_answer_and_a_hiring_team_never_does(client, me, hr):
    mine = status(client, me)
    assert (mine["needs_about_you"], mine["welcomed"], mine["guide_hidden"]) == (True, False, False)
    assert status(client, hr)["needs_about_you"] is False
    assert answer(client, hr, **YOU).status_code == 403
    assert client.get(GUIDE, headers=hr).status_code == 403
    nobody = auth(make_token(account_type=None))
    assert status(client, nobody)["needs_about_you"] is False


def test_each_screen_is_saved_and_only_the_last_one_finishes(client, me):
    assert answer(client, me, **YOU).json()["needs_about_you"] is True
    assert answer(client, me, **WHERE).json()["needs_about_you"] is True
    saved = client.get(PROFILE, headers=me).json()
    assert {k: saved["personal"][k] for k in YOU} == YOU
    assert {k: saved["about"][k] for k in WHERE} == WHERE
    assert answer(client, me, finish=True).json()["needs_about_you"] is False
    assert status(client, me)["needs_about_you"] is False


@pytest.mark.parametrize("left_out", [*YOU, *WHERE])
def test_the_server_refuses_to_finish_with_a_required_answer_missing(client, me, left_out):
    answers = {k: v for k, v in {**YOU, **WHERE}.items() if k != left_out}
    res = answer(client, me, **answers, finish=True)
    assert res.status_code == 422
    assert status(client, me)["needs_about_you"] is True


@pytest.mark.parametrize(
    "wrong",
    [
        {"birth": ""},
        {"birth": "1997-02-31"},
        {"birth": f"{date.today().year - 17}-01-01"},
        {"gender": ""},
        {"gender": "other"},
        {"nationality": "  "},
        {"country": ""},
        {"city": " "},
        {"phone": "+20"},
        {"phone": "call me later"},
        {"phone": "+20 100 555 0101 ext nine"},
        {"military": "sometimes"},
        {"marital": "engaged"},
        {"cv_consent": "yes"},
    ],
)
def test_wrong_answers_are_refused_and_nothing_is_saved(client, me, wrong):
    answer(client, me, **YOU, **WHERE)
    before = client.get(PROFILE, headers=me).json()
    assert answer(client, me, **wrong).status_code == 422
    assert client.get(PROFILE, headers=me).json() == before


def test_agreeing_to_the_notice_is_part_of_every_screen(client, me, uid):
    assert client.put(URL, json=YOU, headers=me).status_code == 422
    answer(client, me, **YOU)
    with get_sessionmaker()() as db:
        profile = db.get(Profile, uid)
        assert profile.cv_consent_version == SEEN and profile.cv_consent_at is not None


def test_military_service_and_marital_status_are_optional(client, me):
    done = answer(client, me, **YOU, **WHERE, military="", marital="", finish=True)
    assert done.status_code == 200 and done.json()["needs_about_you"] is False


def test_the_rest_of_the_profile_stays_as_it_was(client, me, uid):
    patch(
        client, me,
        about={"headline": "Engineer", "summary": "Mine.", "phone2": "+20 111"},
        personal={"licence": "yes", "military": "completed"},
        work=[WORK],
    )  # fmt: skip
    # Saved before links were only for social pages; answering must not remove it.
    old = ["https://github.com/omar-test/ledger"]
    with get_sessionmaker()() as db:
        row = db.get(CandidateProfile, uid)
        row.about = {**row.about, "links": old}
        db.commit()
    before = client.get(PROFILE, headers=me).json()
    answer(client, me, **YOU, **WHERE, finish=True)
    after = client.get(PROFILE, headers=me).json()
    assert after["about"] == {**before["about"], **WHERE}
    assert after["personal"] == {**before["personal"], **YOU}
    assert after["work"] == before["work"]
    with get_sessionmaker()() as db:
        assert db.get(CandidateProfile, uid).about["links"] == old


def test_clearing_the_profile_later_does_not_ask_again(client, me):
    answer(client, me, **YOU, **WHERE, finish=True)
    assert client.delete(PROFILE, headers=me).is_success
    assert status(client, me)["needs_about_you"] is False


def test_prefer_not_to_say_is_never_shown(client, me):
    answer(client, me, **YOU, **WHERE, marital="prefer_not", finish=True)
    assert client.get(PROFILE, headers=me).json()["personal"]["marital"] == "prefer_not"
    slug = share(client, me, show=["marital", "gender"]).json()["sharing"]["slug"]
    seen = public(client, slug)
    assert seen.json()["personal"]["marital"] == "" and "prefer_not" not in seen.text
    assert seen.json()["personal"]["gender"] == "male"


def test_answers_stay_private_when_the_profile_becomes_public(client, me):
    answer(client, me, **YOU, **WHERE, military="completed", marital="single", finish=True)
    slug = share(client, me).json()["sharing"]["slug"]
    page = public(client, slug).json()
    assert not any(page["personal"].values()) and page["about"]["phone"] == ""


def test_the_welcome_and_hiding_the_guide_are_remembered(client, me, hr):
    def change(**body):
        return client.patch(ME, json=body, headers=me).json()

    assert change(welcomed=True)["welcomed"] is True
    assert change(guide_hidden=True)["guide_hidden"] is True
    assert status(client, me)["welcomed"] and status(client, me)["guide_hidden"]
    assert change(guide_hidden=False)["guide_hidden"] is False
    assert client.patch(ME, json={"guide_hidden": True}, headers=hr).status_code == 403


# ------------------------------------------------------------------------------- the guide


def test_each_step_ticks_when_it_is_really_done(client, me, uid, storage, coach_llm):  # noqa: F811
    def guide():
        return client.get(GUIDE, headers=me).json()

    nothing = {
        "cv": False, "profile": False, "check": False, "tailor": False, "share": False,
        "assessment_id": None,
    }  # fmt: skip
    assert guide() == nothing
    answer(client, me, **YOU, **WHERE, finish=True)
    assert guide() == nothing, "the answers of step 2 are not a finished profile"
    cv, aid = assessed(client, me, storage, coach_llm)
    assert guide() == {**nothing, "cv": True, "check": True, "assessment_id": aid}
    patch(client, me, skills={"skills": ["Python"], "languages": [], "certificates": []})
    assert guide()["profile"] is True
    share(client, me)
    assert guide()["share"] is True and guide()["tailor"] is False
    with get_sessionmaker()() as db:
        db.add(
            CVDocument(
                user_id=uid, storage_path="t", filename="t.pdf", kind="pdf", size_bytes=1,
                sha256="0" * 64, derived_from_id=cv,
            )
        )  # fmt: skip
        db.commit()
    assert guide()["tailor"] is True


def test_a_check_counts_while_it_runs_but_not_if_it_failed(client, me, storage, coach_llm):  # noqa: F811
    _cv, aid = assessed(client, me, storage, coach_llm)
    for state, ticked in (("pending", True), ("failed", False)):
        with get_sessionmaker()() as db:
            db.get(Assessment, aid).status = state
            db.commit()
        assert client.get(GUIDE, headers=me).json()["check"] is ticked


def test_the_answers_never_reach_the_ai(client, me, storage, coach_llm):  # noqa: F811
    secret = {"nationality": "Zambia", "country": "Mongolia", "city": "Erdenet"}
    answer(client, me, **{**YOU, **WHERE, **secret}, military="postponed", marital="prefer_not",
           finish=True)  # fmt: skip
    tailor(client, me, storage, coach_llm, "Built pipelines in Python", [])
    said = "\n".join([c["prompt"] for c in coach_llm.json_calls] + coach_llm.embedded)
    assert coach_llm.json_calls
    hidden = [*secret.values(), YOU["birth"], WHERE["phone"], "postponed", "prefer_not"]
    assert [x for x in hidden if x in said] == []


def test_the_guide_only_looks_at_my_own_things(client, me, storage, coach_llm):  # noqa: F811
    other = auth(make_token(account_type="candidate"))
    assessed(client, other, storage, coach_llm)
    patch(client, other, work=[WORK])
    share(client, other)
    assert not any(client.get(GUIDE, headers=me).json().values())
    assert upload_cv(client, me).status_code == 201
    assert client.get(GUIDE, headers=me).json()["cv"] is True


# ------------------------------------------------------------------- existing people, export


def test_only_people_with_every_answer_are_marked_done(client, uid):
    """What migration 0013 does to accounts made before step 2 existed."""
    from importlib import import_module

    whole = {"about": dict(WHERE), "personal": dict(YOU)}
    people = {uuid.uuid4(): whole, uuid.uuid4(): {**whole, "about": {**WHERE, "phone": " "}}}
    people[uuid.uuid4()] = {**whole, "personal": {"birth": "1997-05-04"}}
    with get_sessionmaker()() as db:
        db.add(Profile(user_id=uid, account_type="candidate"))
        for person, saved in people.items():
            db.add(Profile(user_id=person, account_type="candidate"))
            db.add(CandidateProfile(user_id=person, **saved))
        db.commit()
        db.execute(text(import_module("migrations.versions.0013_about_you").MARK_DONE))
        db.commit()
        done = [db.get(Profile, p) for p in [*people, uid]]
        assert [p.about_done_at is not None for p in done] == [True, False, False, False]
        assert [p.welcomed_at is not None for p in done] == [True, False, False, False]


def test_the_dates_are_in_the_downloaded_copy(client, me):
    answer(client, me, **YOU, **WHERE, marital="prefer_not", finish=True)
    z = unzip(client.get(f"{ME}/export", headers=me))
    account = json.loads(z.read("account.json"))
    assert account["about_you_finished_at"] and account["guide_hidden_at"] is None
    assert json.loads(z.read("profile.json"))["personal"]["birth"] == YOU["birth"]


# --------------------------------------------------------- signs only the CV's font understands


def test_an_old_open_page_cannot_save_broken_signs_again(client, me):
    saved = patch(
        client, me,
        about={"headline": "Engineer \ue082 Lead"},
        work=[{**WORK, "company": "Acme \ue081EG\ue082"}],
    )  # fmt: skip
    assert saved["work"][0]["company"] == "Acme (EG)"
    assert "\ue082" not in json.dumps(saved, ensure_ascii=False)
