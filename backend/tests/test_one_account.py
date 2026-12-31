"""One inbox has one account: adding "+", or dots in Gmail, never makes a new person. The
database refuses it at sign-up (before Supabase emails a link), and the API refuses it again."""

import json
import threading
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, text

from app.core.db import get_sessionmaker
from app.models import DeletedAccount, Profile
from tests.conftest import auth, emailed_code, make_token
from tests.test_delete_account import leave, move_block

pytestmark = pytest.mark.usefixtures("db_clean")

SAME = [
    ("mona.ali@gmail.com", "Mona.Ali@Gmail.com"),
    ("mona.ali@gmail.com", "mona.ali+1@gmail.com"),
    ("mona.ali+cv@gmail.com", "mona.ali+jobs+2@gmail.com"),
    ("mona.ali@gmail.com", "m.o.n.a.a.l.i@gmail.com"),
    ("mona.ali@gmail.com", "monaali+x@googlemail.com"),
    ("mona@example.com", "mona+1@example.com"),
    ("mona@icloud.com", "mona@me.com"),
    ("mona@mac.com", "mona+a@icloud.com"),
]
DIFFERENT = [
    ("mona@example.com", "mona2@example.com"),
    ("mona.ali@example.com", "monaali@example.com"),  # dots only mean nothing in Gmail
    ("mona@gmail.com", "mona@example.com"),
    ("mona@proton.me", "mona@pm.me"),
    ("+a@example.com", "+b@example.com"),
]


def join(client, email, *, uid=None, account_type="candidate"):
    token = make_token(uid or uuid.uuid4(), account_type=account_type, email=email)
    return client.get("/api/me", headers=auth(token))


def sign_up(email) -> dict:
    """What the database answers Supabase, just before it would create the user."""
    event = {"metadata": {"name": "before-user-created"}, "user": {"email": email}}
    with get_sessionmaker()() as s:
        return s.scalar(
            text("SELECT ot_private.before_user_created(CAST(:e AS jsonb))"),
            {"e": json.dumps(event)},
        )


def profiles() -> int:
    with get_sessionmaker()() as s:
        return s.scalar(select(func.count()).select_from(Profile))


@pytest.mark.parametrize(("first", "second"), SAME)
def test_another_spelling_of_the_same_inbox_is_refused(client, first, second):
    assert join(client, first).status_code == 200
    refused = join(client, second)
    assert refused.status_code == 409
    assert "already in use" in refused.json()["detail"]
    assert profiles() == 1
    # The sign-up form gets the same words, and nothing is emailed.
    error = sign_up(second)["error"]
    assert error == {"http_code": 409, "message": refused.json()["detail"]}


@pytest.mark.parametrize(("first", "second"), DIFFERENT)
def test_other_people_are_not_mixed_up(client, first, second):
    assert join(client, first).status_code == 200
    assert sign_up(second) == {}
    assert join(client, second).status_code == 200


@pytest.mark.parametrize(("first", "second"), [("mona@gmail.com", "mona@gmail.com"), *SAME])
def test_another_spelling_waits_too_after_deleting(client, first, second):
    leave(client, email=first)
    assert join(client, second).status_code == 410
    error = sign_up(second)["error"]
    assert error["http_code"] == 409
    # The website turns the time into the person's own; it has to be one it can read.
    when = datetime.fromisoformat(error["message"].split(" again from ")[1].rstrip("."))
    assert timedelta(days=6, hours=23) < when - datetime.now(UTC) <= timedelta(days=7)

    move_block(-timedelta(days=7))
    assert sign_up(second) == {}
    assert join(client, second).status_code == 200


@pytest.mark.parametrize("account_type", ["hr", "candidate"])
def test_someone_new_from_google_is_told_before_choosing_a_side(client, auth_admin, account_type):
    join(client, "mona@gmail.com")
    new = auth(make_token(account_type=None, email="mo.na@gmail.com"))
    assert client.get("/api/me", headers=new).status_code == 409
    body = {"account_type": account_type, "cv_consent": "2026-12-29"}
    assert client.post("/api/me/account-type", json=body, headers=new).status_code == 409
    assert auth_admin.calls == []
    assert profiles() == 1


def test_accounts_that_already_share_an_inbox_keep_working(client):
    ids = [uuid.uuid4(), uuid.uuid4()]
    with get_sessionmaker()() as s, s.begin():
        for i, uid in enumerate(ids):
            s.add(Profile(user_id=uid, account_type="candidate", email=f"mona+{i}@gmail.com"))
    for i, uid in enumerate(ids):
        assert join(client, f"mona+{i}@gmail.com", uid=uid).status_code == 200


def test_two_sign_ups_at_once_make_one_account(client):
    gate, codes = threading.Barrier(4), []

    def go(i: int) -> None:
        gate.wait()
        codes.append(join(client, f"mona+{i}@gmail.com").status_code)

    threads = [threading.Thread(target=go, args=(i,)) for i in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(codes) == [200, 409, 409, 409]
    assert profiles() == 1


# ------------------------------------------------------------------ changing the email


def test_the_old_address_waits_after_an_email_change(client):
    uid = uuid.uuid4()
    assert join(client, "old@example.com", uid=uid).status_code == 200
    assert join(client, "new@example.com", uid=uid).status_code == 200
    assert "again from" in sign_up("old+1@example.com")["error"]["message"]
    assert join(client, "old@example.com").status_code == 410
    # The person themselves is never locked out, also if they change back.
    assert join(client, "old@example.com", uid=uid).status_code == 200

    move_block(-timedelta(days=7))
    assert join(client, "new@example.com").status_code == 200


def test_changing_only_the_spelling_starts_no_wait(client):
    uid = uuid.uuid4()
    join(client, "mona@gmail.com", uid=uid)
    join(client, "mona+1@gmail.com", uid=uid)
    with get_sessionmaker()() as s:
        assert s.scalar(select(func.count()).select_from(DeletedAccount)) == 0


def test_a_wait_that_is_over_can_start_again(client):
    uid = uuid.uuid4()
    for email in ("a@example.com", "b@example.com", "a@example.com"):
        join(client, email, uid=uid)
    move_block(-timedelta(days=8))
    join(client, "b@example.com", uid=uid)
    assert join(client, "a@example.com").status_code == 410


def test_changing_the_email_and_deleting_blocks_both_addresses(client):
    uid = uuid.uuid4()
    join(client, "old@example.com", uid=uid)
    # Straight from the change to deleting: the API hasn't seen the new address before.
    me = auth(make_token(uid, account_type="candidate", email="new@x.com", amr=emailed_code()))
    assert client.delete("/api/me/account", headers=me).status_code == 204
    for email in ("old@example.com", "new@x.com", "old+1@example.com"):
        assert sign_up(email)["error"], email
        assert join(client, email).status_code == 410, email


# ------------------------------------------------------------------ the sign-up check itself


@pytest.mark.parametrize("event", ["{}", "null", '{"user": {}}', '{"user": {"email": ""}}', "[]"])
def test_an_event_without_an_email_is_let_through(client, event):
    join(client, "mona@example.com")
    with get_sessionmaker()() as s:
        sql = text("SELECT ot_private.before_user_created(CAST(:e AS jsonb))")
        assert s.scalar(sql, {"e": event}) == {}


def test_a_fault_in_the_check_never_stops_sign_ups(client):
    join(client, "mona@example.com")
    with get_sessionmaker()() as s:
        s.execute(text("ALTER TABLE profiles RENAME COLUMN email TO gone"))
        event = {"e": '{"user": {"email": "mona@example.com"}}'}
        sql = text("SELECT ot_private.before_user_created(CAST(:e AS jsonb))")
        assert s.scalar(sql, event) == {}
        s.rollback()


def test_nobody_else_can_ask_the_database_who_has_an_account(client):
    with get_sessionmaker()() as s:
        for role in ("anon", "authenticated"):
            for fn in ("before_user_created(jsonb)", "email_fingerprint(text)", "email_key(text)"):
                sql = text("SELECT has_function_privilege(:r, :f, 'EXECUTE')")
                assert s.scalar(sql, {"r": role, "f": f"ot_private.{fn}"}) is False
