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
# Never send real mail from tests.
os.environ["BREVO_API_KEY"] = ""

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
from app.services.cascade.llm_tiers import DeepEvaluation, QuickScore  # noqa: E402
from app.services.mail import MailUnavailable, get_mailer  # noqa: E402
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


def emailed_code(age_s: int = 0) -> list[dict[str, Any]]:
    """The `amr` claim Supabase puts in a token when someone enters a code from their email."""
    return [{"method": "otp", "timestamp": int(time.time()) - age_s}]


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


QUICK_DEFAULT = {
    "score": 80,
    "ats_score": 75,
    "ats_issues": ["No summary of achievements"],
    "matched_keywords": ["Python"],
    "missing_keywords": ["Terraform"],
    "experience_years": 6,
    "education": "BSc Computer Science",
    "country": "Germany",
    "city": "Berlin",
    "certifications": [],
    "languages": ["English", "German"],
    "expected_salary": None,
    "reasoning": "Strong Python backend background.",
}
DEEP_DEFAULT = {
    "score": 86,
    "verdicts": [{"requirement": "Python", "met": "yes", "evidence": "6 years of Python"}],
    "strengths": ["Python APIs at scale"],
    "concerns": [],
    "reasoning": "Clear evidence for every required skill.",
}


def bag_of_words(text_: str) -> list[float]:
    """Deterministic stand-in embedding: cosine similarity tracks shared words."""
    import hashlib
    import math
    import re

    v = [0.0] * 768
    for tok in re.findall(r"[a-z0-9+#]+", text_.casefold()):
        v[int(hashlib.md5(tok.encode()).hexdigest(), 16) % 768] += 1.0  # noqa: S324
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / n for x in v]


class FakeLLM:
    """Deterministic stand-in for Gemini. Set `.json_value` / `.fail` per test."""

    def __init__(self) -> None:
        self.json_value: Any = None
        # Per-schema answers (schema class -> value) take precedence over json_value.
        self.json_by_schema: dict[type, Any] = {
            QuickScore: QUICK_DEFAULT,
            DeepEvaluation: DEEP_DEFAULT,
        }
        self.fail = False
        # Fail only calls for these schemas (e.g. make T3 fail but not T2).
        self.fail_schemas: set[type] = set()
        self.embed_fail = False
        self.json_calls: list[dict[str, Any]] = []
        self.embedded: list[str] = []
        self.embed_calls = 0

    def generate_json(self, *, models, system, prompt, schema, attachments=()):
        self.json_calls.append(
            {
                "models": list(models),
                "prompt": prompt,
                "schema": schema,
                "attachments": list(attachments),
            }
        )
        if self.fail or schema in self.fail_schemas:
            raise AIUnavailable("Every AI model is busy right now. Try again in a minute.")
        raw = self.json_by_schema.get(schema, self.json_value)
        value = raw if isinstance(raw, schema) else schema.model_validate(raw or {})
        return AIResult(
            value=value, model="fake-flash", input_tokens=100, output_tokens=20, thinking_tokens=5
        )

    def embed(self, texts, task):
        if self.embed_fail:
            raise AIUnavailable("The embedding service is unavailable.")
        self.embedded.extend(texts)
        self.embed_calls += 1
        return Embeddings(vectors=[bag_of_words(t) for t in texts], model="fake-embedding")


class FakeAuthAdmin:
    def __init__(self) -> None:
        self.calls: list[tuple[uuid.UUID, dict[str, Any]]] = []

    def merge_app_metadata(self, user_id: uuid.UUID, data: dict[str, Any]) -> None:
        self.calls.append((user_id, data))

    def delete_user(self, user_id: uuid.UUID) -> None:
        if getattr(self, "fail_delete", False):
            raise RuntimeError("auth admin unavailable")
        self.deleted = [*getattr(self, "deleted", []), user_id]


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


class FakeMailer:
    """Keeps what would have been emailed. Set `.fail = True` to simulate an outage."""

    def __init__(self) -> None:
        self.sent: list[dict[str, str]] = []
        self.checks = 0
        self.fail = False

    def send(self, reply_to: str, subject: str, text: str) -> None:
        if self.fail:
            raise MailUnavailable("mail is down")
        self.sent.append({"reply_to": reply_to, "subject": subject, "text": text})

    def check(self) -> None:
        if self.fail:
            raise MailUnavailable("mail is down")
        self.checks += 1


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


# The parts we use of the tables Supabase keeps its accounts and sign-ins in. They are made
# before our migrations run, as on Supabase, so our triggers on them are tested as well.
SUPABASE_TABLES = """
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY, email text, encrypted_password text, email_confirmed_at timestamptz,
  confirmation_sent_at timestamptz, email_change text DEFAULT '',
  raw_app_meta_data jsonb, raw_user_meta_data jsonb
);
CREATE TABLE IF NOT EXISTS auth.sessions (
  id uuid PRIMARY KEY, user_id uuid NOT NULL, created_at timestamptz, updated_at timestamptz,
  not_after timestamptz, refreshed_at timestamp, user_agent text, ip inet
);
"""


def _stand_in_for_supabase() -> None:
    # Supabase's own database is called "postgres". The tests empty these tables.
    assert make_url(TEST_DATABASE_URL).database != "postgres", "Give the tests their own database."
    with db_module.get_engine().begin() as conn:
        conn.execute(text(SUPABASE_TABLES))


@pytest.fixture(scope="session")
def migrated_db() -> Iterator[None]:
    _ensure_database()
    _stand_in_for_supabase()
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
        tables = [*tables, "auth.users", "auth.sessions"]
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
def mailer() -> FakeMailer:
    return FakeMailer()


@pytest.fixture
def app_factory(
    auth_admin: FakeAuthAdmin, llm: FakeLLM, storage: FakeStorage, mailer: FakeMailer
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
        app.dependency_overrides[get_mailer] = lambda: mailer
        return app

    return build


@pytest.fixture
def client(app_factory: Callable[..., Any]) -> TestClient:
    return TestClient(app_factory())
