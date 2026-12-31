"""End-to-end against the local Supabase CLI stack: real signup, real tokens, real JWKS.

Runs only when OT_IT_SUPABASE_URL, OT_IT_SUPABASE_PUBLISHABLE_KEY and
OT_IT_SUPABASE_SECRET_KEY are set (see backend/README.md); skipped otherwise.
"""

import html
import os
import re
import time
import uuid

import httpx
import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, make_url, text
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import TokenVerifier, get_token_verifier
from app.services.supabase_admin import SupabaseAuthAdmin, get_auth_admin
from tests.conftest import TEST_DATABASE_URL, auth

URL = os.environ.get("OT_IT_SUPABASE_URL", "")
PUBLISHABLE = os.environ.get("OT_IT_SUPABASE_PUBLISHABLE_KEY", "")
SECRET = os.environ.get("OT_IT_SUPABASE_SECRET_KEY", "")

pytestmark = [
    pytest.mark.supabase,
    pytest.mark.skipif(not (URL and PUBLISHABLE and SECRET), reason="local Supabase not set up"),
    pytest.mark.usefixtures("db_clean"),
]

PASSWORD = "it-Password-123!"
# The inbox local Supabase puts every email in.
MAILPIT = os.environ.get("OT_IT_MAILPIT_URL", "http://127.0.0.1:54324")


def new_address() -> str:
    return f"it-{uuid.uuid4().hex[:10]}@example.com"


class Users:
    def __init__(self) -> None:
        self.ids: list[str] = []
        self.admin = {"apikey": SECRET, "Authorization": f"Bearer {SECRET}"}

    def create(self, account_type: str | None = None, email: str | None = None, **said) -> str:
        """Someone who has confirmed their email and, if given, already chosen a side."""
        email = email or new_address()
        res = httpx.post(
            f"{URL}/auth/v1/admin/users",
            headers=self.admin,
            json={
                "email": email,
                "password": PASSWORD,
                "email_confirm": True,
                "user_metadata": said,
                "app_metadata": {"account_type": account_type} if account_type else {},
            },
        )
        res.raise_for_status()
        self.ids.append(res.json()["id"])
        return email

    def sign_in(self, email: str) -> dict:
        res = httpx.post(
            f"{URL}/auth/v1/token?grant_type=password",
            headers={"apikey": PUBLISHABLE},
            json={"email": email, "password": PASSWORD},
        )
        res.raise_for_status()
        return res.json()

    def refresh(self, refresh_token: str) -> dict:
        res = httpx.post(
            f"{URL}/auth/v1/token?grant_type=refresh_token",
            headers={"apikey": PUBLISHABLE},
            json={"refresh_token": refresh_token},
        )
        res.raise_for_status()
        return res.json()

    def uuids(self) -> list[uuid.UUID]:
        return [uuid.UUID(i) for i in self.ids]

    def cleanup(self) -> None:
        for uid in self.ids:
            httpx.delete(f"{URL}/auth/v1/admin/users/{uid}", headers=self.admin)


@pytest.fixture
def users():
    u = Users()
    yield u
    u.cleanup()


@pytest.fixture
def real_client(app_factory) -> TestClient:
    app = app_factory()
    jwks = jwt.PyJWKClient(f"{URL}/auth/v1/.well-known/jwks.json")
    verifier = TokenVerifier(
        resolve_key=lambda t: jwks.get_signing_key_from_jwt(t).key,
        issuer=f"{URL}/auth/v1",
        audience="authenticated",
    )
    app.dependency_overrides[get_token_verifier] = lambda: verifier
    app.dependency_overrides[get_auth_admin] = lambda: SupabaseAuthAdmin(URL, SECRET)
    return TestClient(app)


def test_the_side_reaches_the_signed_token(users, real_client):
    session = users.sign_in(users.create("candidate"))
    claims = jwt.decode(session["access_token"], options={"verify_signature": False})
    assert claims["app_metadata"]["account_type"] == "candidate"

    me = real_client.get("/api/me", headers=auth(session["access_token"]))
    assert me.status_code == 200
    assert me.json()["account_type"] == "candidate"
    assert me.json()["workspace"] is None


def test_nobody_gives_themselves_a_side_from_the_browser(users):
    # user_metadata is user-editable, so nothing copies a side out of it.
    session = users.sign_in(users.create())
    res = httpx.put(
        f"{URL}/auth/v1/user",
        headers={"apikey": PUBLISHABLE, "Authorization": f"Bearer {session['access_token']}"},
        json={"data": {"account_type": "hr"}},
    )
    assert res.status_code == 200
    refreshed = users.refresh(session["refresh_token"])
    claims = jwt.decode(refreshed["access_token"], options={"verify_signature": False})
    assert "account_type" not in claims.get("app_metadata", {})


def test_google_style_user_chooses_type_once(users, real_client):
    session = users.sign_in(users.create())  # e.g. Google sign-in carries no choice
    token = session["access_token"]
    assert real_client.get("/api/me", headers=auth(token)).json()["needs_account_type"] is True

    res = real_client.post("/api/me/account-type", json={"account_type": "hr"}, headers=auth(token))
    assert res.status_code == 200 and res.json()["refresh_session"] is True

    fresh = users.refresh(session["refresh_token"])["access_token"]
    ws = real_client.get("/api/hr/workspace", headers=auth(fresh))
    assert ws.status_code == 200 and ws.json()["role"] == "admin"

    again = real_client.post(
        "/api/me/account-type",
        json={"account_type": "candidate", "cv_consent": "2026-12-29"},
        headers=auth(fresh),
    )
    assert again.status_code == 409


def test_a_code_from_the_email_lets_someone_delete_their_account(users, real_client):
    email = users.create("hr")
    password = auth(users.sign_in(email)["access_token"])
    assert real_client.get("/api/me", headers=password).status_code == 200
    assert real_client.delete("/api/me/account", headers=password).status_code == 403

    # The same code Supabase would email; asking for it here avoids reading the inbox.
    link = httpx.post(
        f"{URL}/auth/v1/admin/generate_link",
        headers=users.admin,
        json={"type": "magiclink", "email": email},
    ).json()
    session = httpx.post(
        f"{URL}/auth/v1/verify",
        headers={"apikey": PUBLISHABLE},
        json={"type": "email", "email": email, "token": link["email_otp"]},
    ).json()
    deleted = real_client.delete("/api/me/account", headers=auth(session["access_token"]))
    assert deleted.status_code == 204
    gone = httpx.get(f"{URL}/auth/v1/admin/users/{users.ids[-1]}", headers=users.admin)
    assert gone.status_code == 404


CALLBACK = "http://localhost:5180/auth/callback"


def sign_up(email: str, password: str = PASSWORD, **said) -> httpx.Response:
    """What the website sends."""
    return httpx.post(
        f"{URL}/auth/v1/signup",
        headers={"apikey": PUBLISHABLE},
        params={"redirect_to": CALLBACK},
        json={"email": email, "password": password, "data": said},
    )


def emails_to(address: str) -> list[dict]:
    """Newest first."""
    res = httpx.get(f"{MAILPIT}/api/v1/search", params={"query": f'to:"{address}"'})
    res.raise_for_status()
    return res.json()["messages"]


def open_link(address: str) -> httpx.Response:
    """What our page does with the newest link once its button is pressed."""
    body = httpx.get(f"{MAILPIT}/api/v1/message/{emails_to(address)[0]['ID']}").json()["HTML"]
    links = set(re.findall(rf'href="({re.escape(CALLBACK)}[^"]*)"', body))
    assert len(links) == 1, links
    query = httpx.URL(html.unescape(links.pop())).params
    return httpx.post(
        f"{URL}/auth/v1/verify",
        headers={"apikey": PUBLISHABLE},
        json={"type": query["type"], "token_hash": query["token_hash"]},
    )


def update_me(session: dict, **changes) -> httpx.Response:
    headers = {"apikey": PUBLISHABLE, "Authorization": f"Bearer {session['access_token']}"}
    return httpx.put(f"{URL}/auth/v1/user", headers=headers, json=changes)


def can_sign_in(email: str, password: str) -> bool:
    res = httpx.post(
        f"{URL}/auth/v1/token?grant_type=password",
        headers={"apikey": PUBLISHABLE},
        json={"email": email, "password": password},
    )
    return res.status_code == 200


@pytest.fixture
def in_supabase_db(users, real_client):
    """Sign-ups are checked in Supabase's own database, so the API has to use it here too."""
    engine = create_engine(make_url(TEST_DATABASE_URL).set(database="postgres"))

    def supabase_db():
        with Session(engine) as db, db.begin():
            yield db

    real_client.app.dependency_overrides[get_db] = supabase_db
    with Session(engine) as db:
        last_job = db.scalar(text("SELECT coalesce(max(id), 0) FROM jobs_queue"))
        waits = set(db.scalars(text("SELECT fingerprint FROM deleted_accounts")))
    yield engine
    with Session(engine) as db, db.begin():
        db.execute(
            text("DELETE FROM jobs_queue WHERE id > :id AND kind = 'forget_deleted_accounts'"),
            {"id": last_job},
        )
        db.execute(
            text("DELETE FROM deleted_accounts WHERE NOT fingerprint = ANY(:w)"),
            {"w": list(waits)},
        )
        db.execute(text("DELETE FROM profiles WHERE user_id = ANY(:u)"), {"u": users.uuids()})
    engine.dispose()


@pytest.mark.parametrize("side", ["candidate", None])
def test_an_inbox_with_an_account_is_refused_before_any_email(users, in_supabase_db, side):
    """Reported on 2026-12-31. The account had been confirmed and had no side, and "+" got in."""
    name = f"mo.xe.{uuid.uuid4().hex[:8]}"
    users.create(side, email=f"{name}@gmail.com")

    for again in (f"{name}+hello@gmail.com", f"{name.replace('.', '')}@googlemail.com"):
        res = sign_up(again)
        assert res.status_code == 409, res.text
        assert res.json()["msg"].startswith("This email is already in use.")
        assert emails_to(again) == []

    # More letters are someone else's inbox. They are welcome, and get their link.
    other = f"{name}.hi22@gmail.com"
    res = sign_up(other)
    assert res.status_code == 200, res.text
    users.ids.append(res.json()["id"])
    assert len(emails_to(other)) == 1

    # Until that link runs out, the same inbox gets no second one under another spelling.
    res = sign_up(f"{name}.hi22+2@gmail.com")
    assert res.status_code == 409, res.text
    assert res.json()["msg"].startswith("We already sent a link to this inbox.")


def test_a_password_typed_before_confirming_never_opens_the_account(users, in_supabase_db):
    """Anyone can type someone else's address. The owner then signs up too, and confirms."""
    email = new_address()
    stranger = sign_up(email, "stranger-pass-1", name="Stranger", company="Theirs")
    users.ids.append(stranger.json()["id"])
    time.sleep(1.1)  # Supabase sends one address at most one email a second
    assert sign_up(email, "owner-typed-2").status_code == 200

    session = open_link(email).json()
    assert not can_sign_in(email, "stranger-pass-1")
    assert not can_sign_in(email, "owner-typed-2")
    chosen = {"name": "Mona", "company": None, "job_title": None}
    res = update_me(session, password="owner-chose-3", data=chosen)
    assert res.status_code == 200, res.text
    assert res.json()["user_metadata"]["name"] == "Mona"
    assert "company" not in res.json()["user_metadata"]
    assert can_sign_in(email, "owner-chose-3")
    assert not can_sign_in(email, "stranger-pass-1")


def test_asking_for_a_reset_instead_does_not_save_the_typed_password(users, in_supabase_db):
    email = new_address()
    users.ids.append(sign_up(email, "stranger-pass-1").json()["id"])
    link = httpx.post(
        f"{URL}/auth/v1/admin/generate_link",
        headers=users.admin,
        json={"type": "recovery", "email": email},
    ).json()
    res = httpx.post(
        f"{URL}/auth/v1/verify",
        headers={"apikey": PUBLISHABLE},
        json={"type": "recovery", "token_hash": link["hashed_token"]},
    )
    assert res.status_code == 200, res.text
    assert not can_sign_in(email, "stranger-pass-1")


def test_a_link_works_once_and_opening_the_page_does_not_use_it(users, in_supabase_db):
    email = new_address()
    users.ids.append(sign_up(email).json()["id"])
    # The link leads to our page, not to Supabase, so a mail scanner can open it.
    assert open_link(email).status_code == 200
    again = open_link(email)
    assert again.status_code == 403 and again.json()["error_code"] == "otp_expired"


@pytest.mark.parametrize(
    ("side", "workspace"),
    [
        ({"account_type": "hr"}, "Acme"),
        ({"account_type": "candidate", "cv_consent": "2026-12-29"}, None),
    ],
)
def test_joining_from_the_first_form_to_the_first_page(
    users, real_client, in_supabase_db, side, workspace
):
    email = new_address()
    users.ids.append(sign_up(email, account_type="hr").json()["id"])
    session = open_link(email).json()
    me = real_client.get("/api/me", headers=auth(session["access_token"])).json()
    assert (me["needs_account_type"], me["needs_password"]) == (True, True)

    said = {"name": "Sara", "company": "Acme", "job_title": "Recruiter"}
    assert update_me(session, password=PASSWORD, data=said).status_code == 200
    token = auth(session["access_token"])
    assert real_client.get("/api/me", headers=token).json()["needs_password"] is False
    assert real_client.post("/api/me/account-type", json=side, headers=token).status_code == 200

    fresh = users.refresh(session["refresh_token"])["access_token"]
    me = real_client.get("/api/me", headers=auth(fresh)).json()
    assert (me["account_type"], me["name"]) == (side["account_type"], "Sara")
    assert (me["workspace"] or {}).get("name") == workspace


def test_an_account_cannot_move_to_an_inbox_that_has_one(users, in_supabase_db):
    taken = users.create()
    session = users.sign_in(users.create("candidate"))
    res = update_me(session, email=taken.replace("@", "+1@"))
    assert res.status_code == 409, res.text
    assert res.json()["message"].startswith("This email is already in use.")
    # Supabase emails before it saves, so our page asks the API first. That link does nothing.
    assert "new_email" not in update_me(session, data={}).json()
    free = new_address()
    assert update_me(session, email=free).json()["new_email"] == free


def test_a_temporary_address_is_refused_before_any_email(users, in_supabase_db):
    email = f"it-{uuid.uuid4().hex[:10]}@mailinator.com"
    res = sign_up(email)
    assert res.status_code == 409, res.text
    assert "temporary email" in res.json()["msg"]
    assert emails_to(email) == []


def test_a_deleted_account_is_told_to_wait_before_any_email(users, real_client, in_supabase_db):
    email = users.create("candidate")
    link = httpx.post(
        f"{URL}/auth/v1/admin/generate_link",
        headers=users.admin,
        json={"type": "magiclink", "email": email},
    ).json()
    session = httpx.post(
        f"{URL}/auth/v1/verify",
        headers={"apikey": PUBLISHABLE},
        json={"type": "email", "email": email, "token": link["email_otp"]},
    ).json()
    me = auth(session["access_token"])
    assert real_client.get("/api/me", headers=me).status_code == 200
    assert real_client.delete("/api/me/account", headers=me).status_code == 204

    for address in (email, email.replace("@", "+1@")):
        res = sign_up(address)
        assert res.status_code == 409, res.text
        assert "You can join with it again from 20" in res.json()["msg"]
        assert emails_to(address) == []


def test_signing_out_one_device_ends_only_that_sign_in(users, real_client):
    """On Supabase's real table of sessions: the columns are there, we may read and delete, and
    deleting a row really ends the sign-in."""
    # Sign-ins live in Supabase's own database, next to the one the other tests use.
    engine = create_engine(make_url(TEST_DATABASE_URL).set(database="postgres"))

    def supabase_db():
        with Session(engine) as db, db.begin():
            yield db

    real_client.app.dependency_overrides[get_db] = supabase_db
    email = users.create("candidate")
    here, other = users.sign_in(email), users.sign_in(email)
    me = auth(here["access_token"])
    try:
        rows = real_client.get("/api/me/devices", headers=me).json()
        assert [r["current"] for r in rows] == [True, False]
        res = real_client.delete(f"/api/me/devices/{rows[1]['id']}", headers=me)
        assert res.status_code == 204, res.text
        assert len(real_client.get("/api/me/devices", headers=me).json()) == 1
        gone = real_client.get("/api/me/devices", headers=auth(other["access_token"]))
        assert gone.status_code == 401
    finally:
        engine.dispose()
    assert users.refresh(here["refresh_token"])["access_token"]
    with pytest.raises(httpx.HTTPStatusError):
        users.refresh(other["refresh_token"])
