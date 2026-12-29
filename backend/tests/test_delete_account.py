"""Deleting an account needs a code from the person's email, removes only what is theirs, and
keeps the same person from joining again for seven days."""

import hashlib
import time
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.core.db import get_sessionmaker
from app.models import (
    AICache,
    Candidate,
    CVChunk,
    CVDocument,
    DeletedAccount,
    Job,
    Membership,
    Profile,
    QueueJob,
    QuotaCounter,
    ScoreRun,
    UsageRecord,
    Workspace,
)
from tests.conftest import auth, emailed_code, make_token
from tests.cvfiles import make_pdf
from tests.test_candidates import PDF, drain, ready_job, upload

pytestmark = pytest.mark.usefixtures("db_clean")

OWNED = (
    Workspace, Membership, Profile, Job, CVDocument, CVChunk, Candidate, ScoreRun, AICache,
    UsageRecord,
)  # fmt: skip


def counts() -> list[int]:
    with get_sessionmaker()() as s:
        rows = [s.scalar(select(func.count()).select_from(t)) for t in OWNED]
        own = select(func.count()).select_from(QuotaCounter).where(QuotaCounter.scope != "global")
        return [*rows, s.scalar(own)]


def screened(client, headers, storage, llm) -> None:
    job_id = ready_job(client, headers)
    res = upload(client, headers, job_id, ("jane.pdf", make_pdf(), PDF))
    assert res.status_code == 201, res.text
    drain(storage, llm)


@pytest.mark.parametrize(
    "amr",
    [
        None,
        [],
        "otp",
        ["otp"],
        [{"method": "otp"}],
        [{"method": "otp", "timestamp": "soon"}],
        [{"method": "password", "timestamp": int(time.time())}],
        [{"method": "oauth", "timestamp": int(time.time())}],
        emailed_code(age_s=11 * 60),
    ],
)
@pytest.mark.parametrize("account_type", ["hr", "candidate"])
def test_nothing_is_deleted_without_a_fresh_code(client, auth_admin, account_type, amr):
    me = auth(make_token(account_type=account_type, amr=amr))
    assert client.get("/api/me", headers=me).status_code == 200
    before = counts()
    res = client.delete("/api/me/account", headers=me)
    assert res.status_code == 403
    assert "code" in res.json()["detail"]
    assert counts() == before
    assert not hasattr(auth_admin, "deleted")


def test_a_code_still_works_after_a_few_minutes(client, auth_admin):
    me = auth(make_token(account_type="candidate", amr=emailed_code(age_s=8 * 60)))
    assert client.delete("/api/me/account", headers=me).status_code == 204


def test_a_hiring_team_deletes_everything_it_has(client, storage, llm, auth_admin):
    uid = uuid.uuid4()
    me = auth(make_token(uid, account_type="hr", amr=emailed_code()))
    screened(client, me, storage, llm)
    before = counts()
    assert all(before)

    auth_admin.fail_delete = True
    assert client.delete("/api/me/account", headers=me).status_code == 503
    assert counts() == before  # nothing removed when the sign-in can't be deleted

    auth_admin.fail_delete = False
    assert client.delete("/api/me/account", headers=me).status_code == 204
    assert auth_admin.deleted == [uid]
    assert not any(counts())
    drain(storage, llm)
    assert storage.objects == {}


def test_other_hiring_teams_keep_everything(client, storage, llm):
    other = auth(make_token(account_type="hr"))
    screened(client, other, storage, llm)
    theirs, files = counts(), dict(storage.objects)

    me = auth(make_token(account_type="hr", amr=emailed_code()))
    screened(client, me, storage, llm)
    assert client.delete("/api/me/account", headers=me).status_code == 204
    drain(storage, llm)
    assert counts() == theirs
    assert storage.objects == files


def test_a_shared_workspace_stays_for_the_people_still_in_it(client, storage, llm):
    leaver, stayer = uuid.uuid4(), uuid.uuid4()
    me = auth(make_token(leaver, account_type="hr", amr=emailed_code()))
    screened(client, me, storage, llm)
    with get_sessionmaker()() as s, s.begin():
        ws = s.scalar(select(Membership.workspace_id).where(Membership.user_id == leaver))
        s.add(Membership(workspace_id=ws, user_id=stayer, role="admin"))

    assert client.delete("/api/me/account", headers=me).status_code == 204
    with get_sessionmaker()() as s:
        assert s.scalars(select(Membership.user_id)).all() == [stayer]
        assert s.scalar(select(func.count()).select_from(Candidate)) == 1
        assert s.scalar(select(func.count()).select_from(Profile)) == 0
    assert storage.objects


def test_someone_who_never_chose_a_side_can_leave(client, auth_admin):
    uid = uuid.uuid4()
    me = auth(make_token(uid, account_type=None, amr=emailed_code()))
    assert client.delete("/api/me/account", headers=me).status_code == 204
    assert auth_admin.deleted == [uid]


# ------------------------------------------------------------------ joining again


def leave(client, *, account_type="candidate", email="mona@example.com") -> uuid.UUID:
    uid = uuid.uuid4()
    me = auth(make_token(uid, account_type=account_type, email=email, amr=emailed_code()))
    assert client.get("/api/me", headers=me).status_code == 200
    res = client.delete("/api/me/account", headers=me)
    assert res.status_code == 204
    days_left = datetime.fromisoformat(res.headers["X-Rejoin-From"]) - datetime.now(UTC)
    assert timedelta(days=6, hours=23) < days_left <= timedelta(days=7)
    return uid


def move_block(by: timedelta) -> None:
    with get_sessionmaker()() as s, s.begin():
        s.execute(update(DeletedAccount).values(until=DeletedAccount.until + by))


@pytest.mark.parametrize("email", ["mona@example.com", " Mona@Example.com "])
@pytest.mark.parametrize("account_type", ["hr", "candidate", None])
def test_the_same_email_cannot_join_again_for_seven_days(client, email, account_type):
    leave(client)
    # Joining again gives a new Supabase user with the same address.
    again = auth(make_token(account_type=account_type, email=email))
    res = client.get("/api/me", headers=again)
    assert res.status_code == 410
    assert "deleted" in res.json()["detail"]
    assert datetime.fromisoformat(res.headers["X-Rejoin-From"]) > datetime.now(UTC)
    assert not any(counts())

    move_block(-timedelta(days=7))
    assert client.get("/api/me", headers=again).status_code == 200


def test_choosing_a_side_is_refused_too(client, auth_admin):
    leave(client)
    again = auth(make_token(account_type=None, email="mona@example.com"))
    res = client.post("/api/me/account-type", json={"account_type": "hr"}, headers=again)
    assert res.status_code == 410
    assert auth_admin.calls == []
    assert not any(counts())


@pytest.mark.parametrize(
    ("account_type", "url"),
    [("hr", "/api/me"), ("hr", "/api/hr/workspace"), ("candidate", "/api/me/cvs")],
)
def test_a_second_device_cannot_bring_the_account_back(client, account_type, url):
    uid = leave(client, account_type=account_type)
    # Its token is still valid, and may still carry an older email address.
    other = auth(make_token(uid, account_type=account_type, email="old@example.com"))
    assert client.get(url, headers=other).status_code == 410
    assert not any(counts())


def test_other_people_can_join(client):
    leave(client)
    new = auth(make_token(account_type="candidate", email="mona2@example.com"))
    assert client.get("/api/me", headers=new).status_code == 200


def test_what_we_keep_does_not_show_the_email_and_is_erased(client, storage, llm):
    uid = leave(client)
    with get_sessionmaker()() as s:
        kept = s.scalars(select(DeletedAccount.fingerprint)).all()
    assert len(kept) == 2
    plain = [str(uid), "mona@example.com"]
    guesses = {hashlib.sha256(p.encode()).hexdigest() for p in plain}
    assert not guesses & set(kept) and not any(p in k for p in plain for k in kept)

    drain(storage, llm)  # not yet
    with get_sessionmaker()() as s, s.begin():
        assert s.scalar(select(func.count()).select_from(DeletedAccount)) == 2
        s.execute(update(QueueJob).values(run_after=QueueJob.run_after - timedelta(days=7)))
    move_block(-timedelta(days=7))
    drain(storage, llm)
    with get_sessionmaker()() as s:
        assert s.scalar(select(func.count()).select_from(DeletedAccount)) == 0


def test_a_failed_deletion_does_not_block_anyone(client, auth_admin):
    me = auth(make_token(account_type="candidate", amr=emailed_code()))
    client.get("/api/me", headers=me)
    auth_admin.fail_delete = True
    assert client.delete("/api/me/account", headers=me).status_code == 503
    with get_sessionmaker()() as s:
        assert s.scalar(select(func.count()).select_from(DeletedAccount)) == 0
