"""Where someone is signed in: read from, and ended in, Supabase's own table of sessions."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text

from app.core import db as db_module
from app.services import devices, places
from tests.conftest import auth, make_token

CHROME_WINDOWS = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/159.0.0.0 Safari/537.36"
)
SAFARI_IPHONE = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1"
)


@pytest.fixture(scope="module")
def auth_sessions(migrated_db):
    """The columns we use of Supabase's auth.sessions; the test database has no `auth` schema.
    CREATE fails if there already is one, so a real one is never dropped below."""
    with db_module.get_engine().begin() as conn:
        conn.execute(text("CREATE SCHEMA auth"))
        conn.execute(
            text(
                "CREATE TABLE auth.sessions (id uuid PRIMARY KEY, user_id uuid NOT NULL, "
                "created_at timestamptz, updated_at timestamptz, not_after timestamptz, "
                "refreshed_at timestamp, user_agent text, ip inet)"
            )
        )
    yield
    with db_module.get_engine().begin() as conn:
        conn.execute(text("DROP SCHEMA auth CASCADE"))


@pytest.fixture(autouse=True)
def clean(auth_sessions, db_clean, monkeypatch):
    packed = places.pack([("1.0.3.0", "1.0.3.255", "EG")], [])
    monkeypatch.setattr(places, "get_places", lambda: places.Places.load(packed))
    yield
    with db_module.get_engine().begin() as conn:
        conn.execute(text("TRUNCATE auth.sessions"))


def signed_in(uid, *, agent=CHROME_WINDOWS, ip="1.0.3.4", days_ago=0, ends=None):
    """One sign-in: its id, and the headers a request from it carries."""
    sid = uuid.uuid4()
    at = datetime.now(UTC) - timedelta(days=days_ago)
    with db_module.get_engine().begin() as conn:
        conn.execute(
            text(
                "INSERT INTO auth.sessions (id, user_id, created_at, updated_at, refreshed_at, "
                "not_after, user_agent, ip) VALUES (:id, :uid, :old, :at, :naive, :ends, :ua, :ip)"
            ),
            {
                "id": sid,
                "uid": uid,
                "old": at - timedelta(days=30),
                "at": at,
                "naive": at.replace(tzinfo=None),
                "ends": ends,
                "ua": agent,
                "ip": ip,
            },
        )
    return sid, auth(make_token(uid, account_type="candidate", session_id=str(sid)))


def test_lists_this_device_first_then_the_newest(client):
    uid = uuid.uuid4()
    phone, _ = signed_in(uid, agent=SAFARI_IPHONE, days_ago=2)
    here, me = signed_in(uid, days_ago=1)
    tablet, _ = signed_in(uid, agent=None, ip=None)

    rows = client.get("/api/me/devices", headers=me).json()
    assert [r["id"] for r in rows] == [str(here), str(tablet), str(phone)]
    assert [r["current"] for r in rows] == [True, False, False]
    assert (rows[0]["browser"], rows[0]["system"], rows[0]["country"]) == (
        "Chrome",
        "Windows",
        "EG",
    )
    assert (rows[1]["browser"], rows[1]["system"], rows[1]["country"]) == (None, None, None)
    assert (rows[2]["browser"], rows[2]["system"]) == ("Safari", "iPhone")
    seen = datetime.fromisoformat(rows[2]["last_active"])
    assert abs(datetime.now(UTC) - timedelta(days=2) - seen) < timedelta(minutes=1)


def test_the_address_and_full_browser_text_stay_on_the_server(client):
    _, me = signed_in(uuid.uuid4())
    body = client.get("/api/me/devices", headers=me).text
    assert "1.0.3.4" not in body
    assert "Mozilla" not in body


def test_ended_sign_ins_are_left_out(client):
    uid = uuid.uuid4()
    signed_in(uid, ends=datetime.now(UTC) - timedelta(minutes=1))
    _, me = signed_in(uid, ends=datetime.now(UTC) + timedelta(days=1))
    assert len(client.get("/api/me/devices", headers=me).json()) == 1


def test_sign_out_one_device_and_leave_the_others(client):
    uid = uuid.uuid4()
    phone, _ = signed_in(uid, agent=SAFARI_IPHONE)
    here, me = signed_in(uid)
    assert client.delete(f"/api/me/devices/{phone}", headers=me).status_code == 204
    assert [r["id"] for r in client.get("/api/me/devices", headers=me).json()] == [str(here)]
    assert client.delete(f"/api/me/devices/{phone}", headers=me).status_code == 404


def test_nobody_sees_or_ends_someone_elses_sign_in(client):
    theirs, them = signed_in(uuid.uuid4())
    _, me = signed_in(uuid.uuid4())
    assert str(theirs) not in client.get("/api/me/devices", headers=me).text
    assert client.delete(f"/api/me/devices/{theirs}", headers=me).status_code == 404
    assert len(client.get("/api/me/devices", headers=them).json()) == 1


def test_a_signed_out_device_cannot_sign_out_the_others(client):
    """Its token works for up to an hour, but not for this."""
    uid = uuid.uuid4()
    lost, lost_headers = signed_in(uid)
    here, me = signed_in(uid)
    client.delete(f"/api/me/devices/{lost}", headers=me)
    assert client.get("/api/me/devices", headers=lost_headers).status_code == 401
    assert client.delete(f"/api/me/devices/{here}", headers=lost_headers).status_code == 401
    assert len(client.get("/api/me/devices", headers=me).json()) == 1


@pytest.mark.parametrize("claim", [None, "nonsense", 5])
def test_a_token_without_a_sign_in_is_refused(client, claim):
    headers = auth(make_token(uuid.uuid4(), session_id=claim))
    assert client.get("/api/me/devices", headers=headers).status_code == 401


def test_needs_sign_in(client):
    assert client.get("/api/me/devices").status_code == 401
    assert client.delete(f"/api/me/devices/{uuid.uuid4()}").status_code == 401


@pytest.mark.parametrize(
    ("agent", "name"),
    [
        (CHROME_WINDOWS, ("Chrome", "Windows")),
        (CHROME_WINDOWS + " Edg/159.0.0.0", ("Edge", "Windows")),
        (CHROME_WINDOWS + " OPR/120.0.0.0", ("Opera", "Windows")),
        (SAFARI_IPHONE, ("Safari", "iPhone")),
        (SAFARI_IPHONE.replace("Version/18.5", "CriOS/159.0"), ("Chrome", "iPhone")),
        (SAFARI_IPHONE.replace("Version/18.5", "FxiOS/150.0"), ("Firefox", "iPhone")),
        (SAFARI_IPHONE.replace("iPhone;", "iPad;"), ("Safari", "iPad")),
        (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 "
            "(KHTML, like Gecko) Version/18.5 Safari/605.1.15",
            ("Safari", "Mac"),
        ),
        (
            "Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0",
            ("Firefox", "Linux"),
        ),
        (
            "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/159.0.0.0 Mobile Safari/537.36",
            ("Chrome", "Android"),
        ),
        (
            "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) "
            "SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36",
            ("Samsung Internet", "Android"),
        ),
        (
            "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/159.0.0.0 Safari/537.36",
            ("Chrome", "ChromeOS"),
        ),
        ("python-httpx/0.28", (None, None)),
        ("", (None, None)),
        (None, (None, None)),
    ],
)
def test_browser_and_system_names(agent, name):
    assert devices.describe(agent) == name
