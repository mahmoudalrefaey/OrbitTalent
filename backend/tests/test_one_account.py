"""One inbox has one account: adding "+", or dots in Gmail, never makes a new person. The
database refuses it at sign-up (before Supabase emails a link), and the API refuses it again.

Both look at Supabase's own list of accounts, so every test here puts people in that list first.
"""

import json
import threading
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError

from app import cli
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
    ("mona@gmail.com", ".mona@gmail.com"),
    ("mona@icloud.com", "mona@me.com"),
    ("mona@mac.com", "mona+a@icloud.com"),
    # Reported on 2026-12-31: the first of these had an account, but had never chosen a side.
    ("mo.xe.882@gmail.com", "mo.xe.882+hello@gmail.com"),
]
DIFFERENT = [
    ("mona@example.com", "mona2@example.com"),
    ("mona.ali@example.com", "monaali@example.com"),  # dots only mean nothing in Gmail
    ("mona@gmail.com", "mona@example.com"),
    ("mona@proton.me", "mona@pm.me"),
    ("+a@example.com", "+b@example.com"),
    # Also from the report: extra letters are another person's inbox, dots or not.
    ("mo.xe.882@gmail.com", "mo.xe.882.hi22@gmail.com"),
]
IN_USE = "This email is already in use."
LINK_SENT = (
    "We already sent a link to this inbox. "
    "Open it to finish signing up, or try again in 15 minutes."
)


def account(email, *, uid=None, confirmed=True, link_age=timedelta(minutes=14), typed="x"):
    """Someone in Supabase's list of accounts, whether or not they ever opened the site."""
    uid = uid or uuid.uuid4()
    now = datetime.now(UTC)
    with get_sessionmaker()() as s, s.begin():
        s.execute(
            text(
                "INSERT INTO auth.users "
                "(id, email, encrypted_password, email_confirmed_at, confirmation_sent_at) "
                "VALUES (:id, :email, :password, :confirmed, :sent) "
                "ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email"
            ),
            {
                "id": uid,
                "email": email.lower(),
                "password": typed,
                "confirmed": now if confirmed else None,
                "sent": now - link_age,
            },
        )
    return uid


def visit(client, uid, email, account_type="candidate"):
    token = make_token(uid, account_type=account_type, email=email)
    return client.get("/api/me", headers=auth(token))


def join(client, email, *, uid=None, account_type="candidate"):
    """Someone who has confirmed their email and opens the site."""
    return visit(client, account(email, uid=uid), email, account_type)


def sign_up(email) -> dict:
    """What the database answers Supabase, just before it would create the user."""
    event = {"metadata": {"name": "before-user-created"}, "user": {"email": email}}
    with get_sessionmaker()() as s:
        return s.scalar(
            text("SELECT ot_private.before_user_created(CAST(:e AS jsonb))"),
            {"e": json.dumps(event)},
        )


def refused(email) -> str:
    error = sign_up(email)["error"]
    assert error["http_code"] == 409
    return error["message"]


def profiles() -> int:
    with get_sessionmaker()() as s:
        return s.scalar(select(func.count()).select_from(Profile))


# ------------------------------------------------------------------ signing up


@pytest.mark.parametrize(("first", "second"), SAME)
def test_another_spelling_of_the_same_inbox_is_refused_before_any_email(client, first, second):
    # They confirmed their email and never came back: no side, so nothing of ours knows them.
    account(first)
    assert profiles() == 0
    assert refused(second).startswith(IN_USE)


@pytest.mark.parametrize(("first", "second"), DIFFERENT)
def test_other_people_are_not_mixed_up(client, first, second):
    assert join(client, first).status_code == 200
    assert sign_up(second) == {}
    assert join(client, second).status_code == 200


def test_an_inbox_with_an_unopened_link_gets_no_second_one(client):
    account("mona@gmail.com", confirmed=False)
    assert refused("mona+1@gmail.com").startswith(LINK_SENT)


def test_a_link_that_ran_out_keeps_nobody_out(client):
    """Or typing someone else's address once would keep them out for good."""
    account("mona@gmail.com", confirmed=False, link_age=timedelta(minutes=16))
    assert sign_up("mona+1@gmail.com") == {}
    assert join(client, "mona+1@gmail.com").status_code == 200


# ------------------------------------------------------------------ the API checks again


@pytest.mark.parametrize(("first", "second"), SAME)
@pytest.mark.parametrize("has_side", [True, False])
def test_the_api_refuses_whoever_got_past_the_sign_up_check(client, first, second, has_side):
    if has_side:
        assert join(client, first).status_code == 200
    else:
        account(first)
    res = join(client, second)
    assert res.status_code == 409
    # The same words as on the sign-up form.
    assert res.json()["detail"] == refused(second)
    assert profiles() == has_side


@pytest.mark.parametrize("account_type", ["hr", "candidate"])
def test_someone_new_from_google_is_told_before_choosing_a_side(client, auth_admin, account_type):
    account("mona@gmail.com")
    uid = account("mo.na@gmail.com")
    new = auth(make_token(uid, account_type=None, email="mo.na@gmail.com"))
    assert client.get("/api/me", headers=new).status_code == 409
    body = {"account_type": account_type, "cv_consent": "2026-12-29"}
    assert client.post("/api/me/account-type", json=body, headers=new).status_code == 409
    assert auth_admin.calls == []
    assert profiles() == 0


def test_the_first_to_confirm_keeps_the_inbox(client):
    """Two links to one inbox, both opened: exactly one of them works, whoever comes back first."""
    first, second = account("mona@gmail.com"), account("mona+1@gmail.com")
    assert visit(client, second, "mona+1@gmail.com").status_code == 409
    assert visit(client, first, "mona@gmail.com").status_code == 200
    assert visit(client, second, "mona+1@gmail.com").status_code == 409


def test_accounts_that_already_share_an_inbox_keep_working(client):
    ids = [account(f"mona+{i}@gmail.com") for i in range(2)]
    with get_sessionmaker()() as s, s.begin():
        for i, uid in enumerate(ids):
            s.add(Profile(user_id=uid, account_type="candidate", email=f"mona+{i}@gmail.com"))
    for i, uid in enumerate(ids):
        assert visit(client, uid, f"mona+{i}@gmail.com").status_code == 200
    third = account("mona@gmail.com")
    assert visit(client, third, "mona@gmail.com").status_code == 409


def test_an_unfinished_account_gives_way_to_one_in_use(client):
    """From before this check: the older account never chose a side, the newer one is in use."""
    older, newer = account("mona@gmail.com"), account("mona+1@gmail.com")
    with get_sessionmaker()() as s, s.begin():
        s.add(Profile(user_id=newer, account_type="candidate", email="mona+1@gmail.com"))
    assert visit(client, older, "mona@gmail.com").status_code == 409
    assert visit(client, newer, "mona+1@gmail.com").status_code == 200


def test_two_sign_ups_at_once_make_one_account(client):
    ids = [account(f"mona+{i}@gmail.com") for i in range(4)]
    gate, codes = threading.Barrier(4), []

    def go(i: int) -> None:
        gate.wait()
        codes.append(visit(client, ids[i], f"mona+{i}@gmail.com").status_code)

    threads = [threading.Thread(target=go, args=(i,)) for i in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(codes) == [200, 409, 409, 409]
    assert profiles() == 1


# ------------------------------------------------------------------ after deleting


@pytest.mark.parametrize(("first", "second"), [("mona@gmail.com", "mona@gmail.com"), *SAME])
def test_another_spelling_waits_too_after_deleting(client, first, second):
    leave(client, email=first)
    assert join(client, second).status_code == 410
    with get_sessionmaker()() as s, s.begin():
        s.execute(text("DELETE FROM auth.users"))
    # The website turns the time into the person's own; it has to be one it can read.
    when = datetime.fromisoformat(refused(second).split(" again from ")[1].rstrip("."))
    # The database's clock and this one can differ a little.
    left = when - datetime.now(UTC)
    assert timedelta(days=6, hours=23) < left < timedelta(days=7, minutes=1)

    move_block(-timedelta(days=7))
    assert sign_up(second) == {}
    assert join(client, second).status_code == 200


# ------------------------------------------------------------------ nothing typed before
# ------------------------------------------------------------------ confirming is trusted


def confirm(uid) -> str | None:
    """Supabase marks the email as confirmed. Returns the password the account has then."""
    with get_sessionmaker()() as s, s.begin():
        s.execute(
            text("UPDATE auth.users SET email_confirmed_at = now() WHERE id = :i"), {"i": uid}
        )
        return s.scalar(text("SELECT encrypted_password FROM auth.users WHERE id = :i"), {"i": uid})


def test_a_password_chosen_before_confirming_never_works(client):
    """Whoever typed the address chose it, and that may not be the owner of the inbox."""
    assert confirm(account("mona@gmail.com", confirmed=False, typed="stranger")) is None


def test_a_password_chosen_after_confirming_stays(client):
    uid = account("mona@gmail.com", confirmed=False)
    confirm(uid)
    with get_sessionmaker()() as s, s.begin():
        s.execute(
            text("UPDATE auth.users SET encrypted_password = 'mine' WHERE id = :i"), {"i": uid}
        )
    assert confirm(uid) == "mine"


def test_a_password_we_set_ourselves_stays(client):
    """Made in the dashboard: no link was emailed, so nobody from outside chose anything."""
    uid = account("mona@gmail.com", confirmed=False, typed="ours")
    with get_sessionmaker()() as s, s.begin():
        s.execute(text("UPDATE auth.users SET confirmation_sent_at = NULL"))
    assert confirm(uid) == "ours"


@pytest.mark.parametrize(
    ("typed", "providers", "needed"),
    [
        (None, ["email"], True),
        ("", ["email"], True),
        (None, [], True),
        ("mine", ["email"], False),
        ("", ["google"], False),
        (None, ["email", "google"], False),
    ],
)
def test_the_page_knows_who_still_has_to_choose_a_password(client, typed, providers, needed):
    uid = account("mona@gmail.com", typed=typed)
    with get_sessionmaker()() as s, s.begin():
        s.execute(
            text("UPDATE auth.users SET raw_app_meta_data = CAST(:m AS jsonb)"),
            {"m": json.dumps({"providers": providers} if providers else {})},
        )
    me = visit(client, uid, "mona@gmail.com", account_type=None).json()
    assert (me["needs_account_type"], me["needs_password"]) == (True, needed)


def test_a_side_sent_with_the_sign_up_is_not_taken_over(client):
    with get_sessionmaker()() as s, s.begin():
        s.execute(
            text(
                "INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data) VALUES "
                "(gen_random_uuid(), 'mona@gmail.com', '{\"provider\": \"email\"}', "
                '\'{"account_type": "hr", "cv_consent": "2026-12-29"}\')'
            )
        )
        assert s.scalar(text("SELECT raw_app_meta_data FROM auth.users")) == {"provider": "email"}


# ------------------------------------------------------------------ changing the email


def change_email(uid, email) -> None:
    """What Supabase does when someone asks to change their email, before it emails anyone."""
    with get_sessionmaker()() as s, s.begin():
        s.execute(
            text("UPDATE auth.users SET email_change = :e WHERE id = :i"), {"e": email, "i": uid}
        )


def ask(client, uid, email):
    me = auth(make_token(uid, account_type="candidate", email="other@example.com"))
    return client.post("/api/me/email-check", json={"email": email}, headers=me)


@pytest.mark.parametrize(("first", "second"), SAME)
def test_an_account_cannot_move_to_an_inbox_that_has_one(client, first, second):
    account(first)
    uid = account("other@example.com")
    with pytest.raises(DBAPIError) as e:
        change_email(uid, second)
    # Supabase answers "PT" and a number with that status, and passes our words on.
    assert e.value.orig.sqlstate == "PT409"
    assert e.value.orig.diag.message_primary.startswith(IN_USE)
    # The website asks before that, so that nothing is emailed.
    asked = ask(client, uid, second)
    assert (asked.status_code, asked.json()["detail"]) == (409, e.value.orig.diag.message_primary)


def test_an_account_can_change_how_its_own_address_is_written(client):
    uid = account("mona@gmail.com")
    for email in ("mona+1@gmail.com", " someone.new@gmail.com "):
        assert ask(client, uid, email).status_code == 204
        change_email(uid, email)
        change_email(uid, "")
    assert ask(client, uid, "a@").status_code == 422
    assert client.post("/api/me/email-check", json={"email": "a@x.com"}).status_code == 401


def test_the_old_address_waits_after_an_email_change(client):
    uid = uuid.uuid4()
    assert join(client, "old@example.com", uid=uid).status_code == 200
    assert join(client, "new@example.com", uid=uid).status_code == 200
    assert "again from" in refused("old+1@example.com")
    assert join(client, "old@example.com").status_code == 410
    with get_sessionmaker()() as s, s.begin():
        s.execute(text("DELETE FROM auth.users WHERE email = 'old@example.com'"))
    # The person themselves is never locked out, also if they change back.
    change_email(uid, "old@example.com")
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
    with get_sessionmaker()() as s, s.begin():
        s.execute(text("DELETE FROM auth.users"))  # the API asks Supabase to do this
    both = ("old@example.com", "new@x.com", "old+1@example.com")
    assert ["again from" in refused(email) for email in both] == [True] * 3
    assert [join(client, email).status_code for email in both] == [410] * 3


# ------------------------------------------------------------------ temporary email addresses


@pytest.fixture
def temp_mail(client):
    cli.load_temp_mail()
    yield
    with get_sessionmaker()() as s, s.begin():
        s.execute(text("DELETE FROM ot_private.temp_mail_domains"))


@pytest.mark.parametrize(
    "email",
    ["a@mailinator.com", "a@YOPMAIL.com", "a+b@guerrillamail.com", "a@x.y.mailinator.com"],
)
def test_temporary_addresses_are_refused(temp_mail, email):
    assert "temporary email" in refused(email)
    with pytest.raises(DBAPIError, match="temporary email"):
        change_email(account("mona@gmail.com"), email)


# Real providers and services that hide someone's address, which are not temporary.
KEPT = """gmail.com googlemail.com outlook.com hotmail.com live.com msn.com yahoo.com ymail.com
yahoo.fr yahoo.co.uk aol.com icloud.com me.com mac.com proton.me protonmail.com pm.me zoho.com
gmx.com gmx.de gmx.net web.de mail.com yandex.com mail.ru fastmail.com tutanota.com tuta.com hey.com
qq.com 163.com naver.com privaterelay.appleid.com duck.com mozmail.com simplelogin.com
passmail.net example.com link.net tedata.net.eg etisalat.ae emirates.net.ae orbit-talent.com
cu.edu.eg edu.eg gov.eg com.eg com.sa edu.sa com co.uk""".split()


def test_real_providers_are_never_on_the_list():
    domains = cli.temp_mail_domains()
    assert len(domains) > 5000
    assert domains.isdisjoint(KEPT)


@pytest.mark.parametrize(
    "email", ["a@gmail.com", "a@my-mailinator.com", "a@mailinator.com.eg", "a@com"]
)
def test_other_addresses_are_welcome(temp_mail, email):
    assert sign_up(email) == {}


def test_loading_the_list_again_replaces_it(temp_mail):
    with get_sessionmaker()() as s, s.begin():
        s.execute(text("INSERT INTO ot_private.temp_mail_domains VALUES ('was-wrong.example')"))
    cli.load_temp_mail()
    assert sign_up("a@was-wrong.example") == {}
    assert refused("a@mailinator.com")


# ------------------------------------------------------------------ the sign-up check itself


@pytest.mark.parametrize("event", ["{}", "null", '{"user": {}}', '{"user": {"email": ""}}', "[]"])
def test_an_event_without_an_email_is_let_through(client, event):
    account("mona@example.com")
    with get_sessionmaker()() as s:
        sql = text("SELECT ot_private.before_user_created(CAST(:e AS jsonb))")
        assert s.scalar(sql, {"e": event}) == {}


def test_a_fault_in_the_check_never_stops_sign_ups(client):
    account("mona@example.com")
    with get_sessionmaker()() as s:
        s.execute(text("ALTER TABLE auth.users RENAME COLUMN email TO gone"))
        event = {"e": '{"user": {"email": "mona@example.com"}}'}
        sql = text("SELECT ot_private.before_user_created(CAST(:e AS jsonb))")
        assert s.scalar(sql, event) == {}
        s.rollback()


def test_nobody_else_can_ask_the_database_who_has_an_account(client):
    with get_sessionmaker()() as s:
        ours = s.scalars(
            text(
                "SELECT p.oid::regprocedure::text FROM pg_proc p "
                "JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'ot_private'"
            )
        ).all()
        assert "ot_private.before_user_created(jsonb)" in ours
        for role in ("anon", "authenticated"):
            for fn in ours:
                sql = text("SELECT has_function_privilege(:r, :f, 'EXECUTE')")
                assert s.scalar(sql, {"r": role, "f": fn}) is False, fn
