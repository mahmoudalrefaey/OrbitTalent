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
# Never reach the real Gemini API from tests (a developer .env may hold a real key).
os.environ["GEMINI_API_KEY"] = ""
os.environ["WORKER_SECRET"] = "test-worker-secret-0123456789abcdef"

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
from app.services.ai.gemini import AIResult, AIUnavailable, Embeddings, get_llm  # noqa: E402
from app.services.storage import StorageNotFound, StorageUnavailable, get_storage  # noqa: E402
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


class FakeLLM:
    """Deterministic stand-in for Gemini. Set `.json_value` / `.fail` per test."""

    def __init__(self) -> None:
        self.json_value: Any = None
        self.fail = False
        self.embed_fail = False
        self.json_calls: list[dict[str, Any]] = []
        self.embedded: list[str] = []

    def generate_json(self, *, models, system, prompt, schema, attachments=()):
        self.json_calls.append(
            {
                "models": list(models),
                "prompt": prompt,
                "schema": schema,
                "attachments": list(attachments),
            }
        )
        if self.fail:
            raise AIUnavailable("Every AI model is busy right now. Try again in a minute.")
        value = (
            self.json_value
            if isinstance(self.json_value, schema)
            else schema.model_validate(self.json_value or {})
        )
        return AIResult(
            value=value, model="fake-flash", input_tokens=100, output_tokens=20, thinking_tokens=5
        )

    def embed(self, texts, task):
        if self.embed_fail:
            raise AIUnavailable("The embedding service is unavailable.")
        self.embedded.extend(texts)
        vecs = []
        for t in texts:
            v = [0.0] * 768
            v[hash(t.casefold()) % 768] = 1.0
            vecs.append(v)
        return Embeddings(vectors=vecs, model="fake-embedding")


class FakeAuthAdmin:
    def __init__(self) -> None:
        self.calls: list[tuple[uuid.UUID, dict[str, Any]]] = []

    def merge_app_metadata(self, user_id: uuid.UUID, data: dict[str, Any]) -> None:
        self.calls.append((user_id, data))


class FakeStorage:
    """In-memory Supabase Storage. Set `.fail = True` to simulate an outage."""

    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, str]] = {}
        self.fail = False
        self.deleted: list[str] = []

    def put(self, path: str, data: bytes, content_type: str) -> None:
        if self.fail:
            raise StorageUnavailable("storage is down")
        self.objects[path] = (data, content_type)

    def get(self, path: str) -> bytes:
        if self.fail:
            raise StorageUnavailable("storage is down")
        if path not in self.objects:
            raise StorageNotFound(path)
        return self.objects[path][0]

    def delete(self, paths: list[str]) -> None:
        if self.fail:
            raise StorageUnavailable("storage is down")
        for p in paths:
            self.objects.pop(p, None)
            self.deleted.append(p)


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
        tables = conn.scalars(
            text(
                "SELECT quote_ident(tablename) FROM pg_tables "
                "WHERE schemaname = 'public' AND tablename <> 'alembic_version'"
            )
        ).all()
        conn.execute(text(f"TRUNCATE {', '.join(tables)} RESTART IDENTITY CASCADE"))


@pytest.fixture
def llm() -> FakeLLM:
    return FakeLLM()


@pytest.fixture
def auth_admin() -> FakeAuthAdmin:
    return FakeAuthAdmin()


@pytest.fixture
def storage() -> FakeStorage:
    return FakeStorage()


@pytest.fixture
def app_factory(
    auth_admin: FakeAuthAdmin, llm: FakeLLM, storage: FakeStorage
) -> Callable[..., Any]:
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
        app.dependency_overrides[get_llm] = lambda: llm
        app.dependency_overrides[get_storage] = lambda: storage
        return app

    return build


@pytest.fixture
def client(app_factory: Callable[..., Any]) -> TestClient:
    return TestClient(app_factory())
