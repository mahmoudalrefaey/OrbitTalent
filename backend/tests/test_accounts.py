import threading
import uuid
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.db import get_sessionmaker
from app.models import Membership, Profile, Workspace
from tests.conftest import auth, make_token

pytestmark = pytest.mark.usefixtures("db_clean")


def _count(model) -> int:
    with get_sessionmaker()() as s:
        return s.scalar(select(func.count()).select_from(model))


def test_hr_first_request_creates_one_workspace(client):
    token = make_token(account_type="hr", email="lina@acme.example")
    first = client.get("/api/me", headers=auth(token)).json()
    second = client.get("/api/me", headers=auth(token)).json()
    assert first["account_type"] == "hr"
    assert first["workspace"] == {
        "id": first["workspace"]["id"],
        "name": "lina's workspace",
        "role": "admin",
    }
    assert second["workspace"] == first["workspace"]
    assert _count(Workspace) == 1
    assert _count(Membership) == 1


def test_concurrent_first_requests_create_exactly_one_workspace(app_factory):
    token = make_token(account_type="hr")
    app = app_factory()
    results: list[int] = []

    def hit():
        with TestClient(app) as c:
            results.append(c.get("/api/me", headers=auth(token)).status_code)

    threads = [threading.Thread(target=hit) for _ in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert results == [200] * 6
    assert _count(Workspace) == 1
    assert _count(Membership) == 1


def test_candidate_gets_profile_but_no_workspace(client):
    res = client.get("/api/me", headers=auth(make_token(account_type="candidate")))
    assert res.status_code == 200
    assert res.json()["workspace"] is None
    assert _count(Profile) == 1
    assert _count(Workspace) == 0


def test_user_without_account_type_gets_no_profile(client):
    res = client.get("/api/me", headers=auth(make_token(account_type=None)))
    assert res.json()["needs_account_type"] is True
    assert _count(Profile) == 0


def test_choose_account_type_sets_claim_once(client, auth_admin):
    uid = uuid.uuid4()
    stale = make_token(uid, account_type=None)
    res = client.post(
        "/api/me/account-type",
        json={"account_type": "candidate", "cv_consent": "2026-12-29"},
        headers=auth(stale),
    )
    assert res.status_code == 200
    assert res.json() == {"account_type": "candidate", "refresh_session": True}
    assert auth_admin.calls == [(uid, {"account_type": "candidate"})]

    # A second attempt with the same stale token but another type is refused,
    # even though the token still carries no account type.
    res = client.post("/api/me/account-type", json={"account_type": "hr"}, headers=auth(stale))
    assert res.status_code == 409
    assert len(auth_admin.calls) == 1


def test_choose_account_type_when_already_set(client, auth_admin):
    token = make_token(account_type="hr")
    same = client.post("/api/me/account-type", json={"account_type": "hr"}, headers=auth(token))
    assert same.status_code == 200 and same.json()["refresh_session"] is False
    other = client.post(
        "/api/me/account-type",
        json={"account_type": "candidate", "cv_consent": "2026-12-29"},
        headers=auth(token),
    )
    assert other.status_code == 409
    assert auth_admin.calls == []


def test_invalid_account_type_value_is_422(client):
    res = client.post(
        "/api/me/account-type",
        json={"account_type": "admin"},
        headers=auth(make_token(account_type=None)),
    )
    assert res.status_code == 422


def test_token_type_that_disagrees_with_profile_is_refused(client):
    uid = uuid.uuid4()
    assert (
        client.get("/api/me", headers=auth(make_token(uid, account_type="candidate"))).status_code
        == 200
    )
    res = client.get("/api/me", headers=auth(make_token(uid, account_type="hr")))
    assert res.status_code == 403


# ------------------------------------------------------------- agreement to how a CV is used


def _profile(uid: uuid.UUID) -> Profile | None:
    with get_sessionmaker()() as s:
        return s.get(Profile, uid)


def test_choosing_job_hunting_saves_the_agreement(client):
    uid = uuid.uuid4()
    before = datetime.now(UTC)
    res = client.post(
        "/api/me/account-type",
        json={"account_type": "candidate", "cv_consent": "2026-12-29"},
        headers=auth(make_token(uid, account_type=None)),
    )
    assert res.status_code == 200
    p = _profile(uid)
    assert p.cv_consent_version == "2026-12-29"
    assert before <= p.cv_consent_at <= datetime.now(UTC)


@pytest.mark.parametrize("consent", [{}, {"cv_consent": None}, {"cv_consent": "yes"}])
def test_choosing_job_hunting_without_agreeing_is_refused(client, auth_admin, consent):
    uid = uuid.uuid4()
    res = client.post(
        "/api/me/account-type",
        json={"account_type": "candidate", **consent},
        headers=auth(make_token(uid, account_type=None)),
    )
    assert res.status_code == 422
    assert _profile(uid) is None and auth_admin.calls == []


def test_hiring_teams_are_not_asked_to_agree(client):
    uid = uuid.uuid4()
    res = client.post(
        "/api/me/account-type",
        json={"account_type": "hr"},
        headers=auth(make_token(uid, account_type=None)),
    )
    assert res.status_code == 200
    assert _profile(uid).cv_consent_at is None


def test_an_agreement_given_at_email_sign_up_is_saved_on_the_first_visit(client):
    uid = uuid.uuid4()
    signed = {
        "account_type": "candidate",
        "cv_consent": {"version": "2026-12-29", "at": "2026-12-29T10:30:00+00:00"},
    }
    token = make_token(uid, app_metadata=signed)
    assert client.get("/api/me", headers=auth(token)).status_code == 200
    p = _profile(uid)
    assert p.cv_consent_version == "2026-12-29"
    assert p.cv_consent_at == datetime(2026, 12, 29, 10, 30, tzinfo=UTC)


@pytest.mark.parametrize("bad", ["yes", {"version": "x"}, {"version": "2026-12-29", "at": "soon"}])
def test_a_malformed_agreement_in_the_token_is_ignored(client, bad):
    uid = uuid.uuid4()
    token = make_token(uid, app_metadata={"account_type": "candidate", "cv_consent": bad})
    assert client.get("/api/me", headers=auth(token)).status_code == 200
    assert _profile(uid).cv_consent_at is None


def test_people_who_joined_before_the_tick_box_keep_working(client):
    uid = uuid.uuid4()
    token = make_token(uid, account_type="candidate")
    assert client.get("/api/me", headers=auth(token)).status_code == 200
    assert _profile(uid).cv_consent_at is None
