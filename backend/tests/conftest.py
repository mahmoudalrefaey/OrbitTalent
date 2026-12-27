"""Test setup.

Tests pin their own settings so they never depend on a developer's .env (audit BUG-14).
They run against a dedicated database (default: `orbittalent_test` on the local Supabase CLI
Postgres; override with TEST_DATABASE_URL) and sign their own tokens with a throwaway key.
"""

import os
import time
import uuid
from collections.abc import Callable, Iterator
from typing import Any

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://postgres:postgres@127.0.0.1:54322/orbittalent_test"
)
os.environ["ENVIRONMENT"] = "test"
os.environ["CORS_ORIGINS"] = '["http://localhost:5173"]'
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ["SUPABASE_URL"] = "http://supabase.test"
os.environ["SUPABASE_SECRET_KEY"] = "test-secret"

import jwt  # noqa: E402
import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import ec  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, make_url, text  # noqa: E402

from app.core import db as db_module  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.core.security import TokenVerifier, get_token_verifier  # noqa: E402
from app.services.supabase_admin import get_auth_admin  # noqa: E402

TEST_ISSUER = "http://supabase.test/auth/v1"
SIGNING_KEY = ec.generate_private_key(ec.SECP256R1())


def make_token(
    user_id: uuid.UUID | None = None,
    account_type: str | None = "hr",
    email: str | None = None,
    *,
    key: Any = SIGNING_KEY,
    algorithm: str = "ES256",
    **claims: Any,
) -> str:
    uid = user_id or uuid.uuid4()
    now = int(time.time())
    payload: dict[str, Any] = {
        "sub": str(uid),
        "aud": "authenticated",
        "iss": TEST_ISSUER,
        "role": "authenticated",
        "iat": now,
        "exp": now + 600,
        "email": email or f"{str(uid)[:8]}@example.com",
        "app_metadata": {"provider": "email"},
    }
    if account_type is not None:
        payload["app_metadata"]["account_type"] = account_type
    payload.update(claims)
    payload = {k: v for k, v in payload.items() if v is not None}
    return jwt.encode(payload, key, algorithm=algorithm)


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


class FakeAuthAdmin:
    def __init__(self) -> None:
        self.calls: list[tuple[uuid.UUID, dict[str, Any]]] = []

    def merge_app_metadata(self, user_id: uuid.UUID, data: dict[str, Any]) -> None:
        self.calls.append((user_id, data))


def _ensure_database() -> None:
    url = make_url(TEST_DATABASE_URL)
    admin = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        exists = conn.scalar(
            text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": url.database}
        )
        if not exists:
            conn.execute(text(f'CREATE DATABASE "{url.database}"'))
        # Plain Postgres (e.g. CI) lacks Supabase's API roles; create them so the
        # lock-down migration and its test behave exactly as on Supabase.
        for role in ("anon", "authenticated"):  # fixed names, not user input
            present = conn.scalar(text("SELECT 1 FROM pg_roles WHERE rolname = :r"), {"r": role})
            if not present:
                conn.execute(text(f"CREATE ROLE {role} NOLOGIN"))
    admin.dispose()


@pytest.fixture(scope="session")
def migrated_db() -> Iterator[None]:
    _ensure_database()
    cfg = Config(os.path.join(os.path.dirname(__file__), "..", "alembic.ini"))
    cfg.set_main_option(
        "script_location", os.path.join(os.path.dirname(__file__), "..", "migrations")
    )
    cfg.cmd_opts = type("Opts", (), {"x": [f"url={TEST_DATABASE_URL}"]})()
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    yield
    db_module.get_engine().dispose()


@pytest.fixture
def db_clean(migrated_db: None) -> Iterator[None]:
    yield
    with db_module.get_engine().begin() as conn:
        conn.execute(text("TRUNCATE workspaces, memberships, profiles RESTART IDENTITY CASCADE"))


@pytest.fixture
def auth_admin() -> FakeAuthAdmin:
    return FakeAuthAdmin()


@pytest.fixture
def app_factory(auth_admin: FakeAuthAdmin) -> Callable[..., Any]:
    def build(extra_routers: tuple[Any, ...] = ()) -> Any:
        get_settings.cache_clear()
        from app.main import create_app

        app = create_app()
        for router in extra_routers:
            app.include_router(router, prefix="/api")
        app.dependency_overrides[get_token_verifier] = lambda: TokenVerifier(
            resolve_key=lambda _t: SIGNING_KEY.public_key(),
            issuer=TEST_ISSUER,
            audience="authenticated",
        )
        app.dependency_overrides[get_auth_admin] = lambda: auth_admin
        return app

    return build


@pytest.fixture
def client(app_factory: Callable[..., Any]) -> TestClient:
    return TestClient(app_factory())
