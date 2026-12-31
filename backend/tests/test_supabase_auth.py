"""End-to-end against the local Supabase CLI stack: real signup, real tokens, real JWKS.

Runs only when OT_IT_SUPABASE_URL, OT_IT_SUPABASE_PUBLISHABLE_KEY and
OT_IT_SUPABASE_SECRET_KEY are set (see backend/README.md); skipped otherwise.
"""

import os
import uuid
from datetime import UTC, datetime

import httpx
import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, make_url, text
from sqlalchemy.orm import Session

from app.core.db import get_db, get_sessionmaker
from app.core.security import TokenVerifier, get_token_verifier
from app.models import Profile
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


class Users:
    def __init__(self) -> None:
        self.ids: list[str] = []
        self.admin = {"apikey": SECRET, "Authorization": f"Bearer {SECRET}"}

    def create(self, user_metadata: dict) -> str:
        email = f"it-{uuid.uuid4().hex[:10]}@example.com"
        res = httpx.post(
            f"{URL}/auth/v1/admin/users",
            headers=self.admin,
            json={
                "email": email,
                "password": PASSWORD,
                "email_confirm": True,
                "user_metadata": user_metadata,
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


def test_signup_choice_reaches_the_signed_token(users, real_client):
    session = users.sign_in(users.create({"account_type": "candidate"}))
    claims = jwt.decode(session["access_token"], options={"verify_signature": False})
    assert claims["app_metadata"]["account_type"] == "candidate"

    me = real_client.get("/api/me", headers=auth(session["access_token"]))
    assert me.status_code == 200
    assert me.json()["account_type"] == "candidate"
    assert me.json()["workspace"] is None


def test_user_cannot_self_assign_via_user_metadata_after_signup(users):
    # user_metadata is user-editable; only the signup trigger copies it, and only once.
    session = users.sign_in(users.create({}))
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
    session = users.sign_in(users.create({}))  # e.g. Google sign-in carries no choice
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


def test_name_company_and_role_from_sign_up_are_saved(users, real_client):
    said = {"account_type": "hr", "name": "Sara", "company": "Acme", "job_title": "Recruiter"}
    token = users.sign_in(users.create(said))["access_token"]
    me = real_client.get("/api/me", headers=auth(token)).json()
    assert (me["name"], me["job_title"], me["workspace"]["name"]) == ("Sara", "Recruiter", "Acme")


def test_agreement_at_email_sign_up_is_stamped_by_the_database(users, real_client):
    session = users.sign_in(users.create({"account_type": "candidate", "cv_consent": "2026-12-29"}))
    claims = jwt.decode(session["access_token"], options={"verify_signature": False})
    consent = claims["app_metadata"]["cv_consent"]
    assert consent["version"] == "2026-12-29"
    stamped = datetime.fromisoformat(consent["at"])
    assert abs((datetime.now(UTC) - stamped).total_seconds()) < 60

    assert real_client.get("/api/me", headers=auth(session["access_token"])).status_code == 200
    with get_sessionmaker()() as s:
        saved = s.get(Profile, uuid.UUID(claims["sub"]))
        assert (saved.cv_consent_version, saved.cv_consent_at) == ("2026-12-29", stamped)


def test_agreement_cannot_be_added_or_changed_from_the_browser(users):
    session = users.sign_in(users.create({"account_type": "candidate"}))
    httpx.put(
        f"{URL}/auth/v1/user",
        headers={"apikey": PUBLISHABLE, "Authorization": f"Bearer {session['access_token']}"},
        json={"data": {"cv_consent": "2026-12-29"}},
    ).raise_for_status()
    fresh = users.refresh(session["refresh_token"])["access_token"]
    claims = jwt.decode(fresh, options={"verify_signature": False})
    assert "cv_consent" not in claims["app_metadata"]


def test_a_code_from_the_email_lets_someone_delete_their_account(users, real_client):
    email = users.create({"account_type": "hr"})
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


def sign_up(email: str) -> httpx.Response:
    """What the website sends."""
    return httpx.post(
        f"{URL}/auth/v1/signup",
        headers={"apikey": PUBLISHABLE},
        json={"email": email, "password": PASSWORD, "data": {"account_type": "candidate"}},
    )


def emails_to(address: str) -> int:
    res = httpx.get(f"{MAILPIT}/api/v1/search", params={"query": f'to:"{address}"'})
    res.raise_for_status()
    return res.json()["messages_count"]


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


def test_an_inbox_with_an_account_is_refused_before_any_email(users, real_client, in_supabase_db):
    email = users.create({"account_type": "candidate"})
    me = auth(users.sign_in(email)["access_token"])
    assert real_client.get("/api/me", headers=me).status_code == 200

    again = email.replace("@", "+1@")
    res = sign_up(again)
    assert res.status_code == 409, res.text
    assert res.json()["msg"].startswith("This email is already in use.")
    assert emails_to(again) == 0

    # Someone else is still welcome, and gets their link.
    other = f"it-{uuid.uuid4().hex[:10]}@example.com"
    res = sign_up(other)
    assert res.status_code == 200, res.text
    users.ids.append(res.json()["id"])
    assert emails_to(other) == 1


def test_a_deleted_account_is_told_to_wait_before_any_email(users, real_client, in_supabase_db):
    email = users.create({"account_type": "candidate"})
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
        assert emails_to(address) == 0


def test_signing_out_one_device_ends_only_that_sign_in(users, real_client):
    """On Supabase's real table of sessions: the columns are there, we may read and delete, and
    deleting a row really ends the sign-in."""
    # Sign-ins live in Supabase's own database, next to the one the other tests use.
    engine = create_engine(make_url(TEST_DATABASE_URL).set(database="postgres"))

    def supabase_db():
        with Session(engine) as db, db.begin():
            yield db

    real_client.app.dependency_overrides[get_db] = supabase_db
    email = users.create({"account_type": "candidate"})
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
