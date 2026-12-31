"""Application settings, read from environment variables (and a local .env in development)."""

from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: Literal["development", "test", "production"] = "development"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    # Browser origins allowed to call the API (JSON list in the env var).
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:5173"])

    # SQLAlchemy URL. Defaults to the local Supabase CLI database.
    database_url: str = "postgresql+psycopg://postgres:postgres@127.0.0.1:54322/postgres"

    # Supabase project (Auth, Storage). Defaults to the local Supabase CLI stack.
    supabase_url: str = "http://127.0.0.1:54321"
    # Server-only key for the Auth admin API and Storage. Never sent to the browser.
    supabase_secret_key: SecretStr = SecretStr("")
    jwt_audience: str = "authenticated"

    # --- Gemini (Google AI Studio key; free tier) ---
    gemini_api_key: SecretStr = SecretStr("")
    gemini_timeout_s: int = 45
    # Ordered fallbacks: a busy/timed-out/rate-limited model hands over to the next one.
    models_extract: list[str] = Field(
        default_factory=lambda: ["gemini-3.5-flash", "gemini-3.5-flash-lite"]
    )
    models_quick: list[str] = Field(
        default_factory=lambda: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]
    )
    models_deep: list[str] = Field(
        default_factory=lambda: ["gemini-3.5-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"]
    )
    embedding_model: str = "gemini-embedding-001"
    embedding_dims: int = 768

    # --- Usage limits (protect the free Gemini quota) ---
    quota_workspace_ai_calls_per_day: int = 300
    quota_user_ai_calls_per_day: int = 50
    quota_global_ai_calls_per_day: int = 1200
    rate_extract_per_minute: int = 6
    rate_search_per_minute: int = 20

    # --- CV uploads and storage ---
    storage_bucket: str = "cvs"
    upload_max_file_bytes: int = 5 * 1024 * 1024
    upload_max_files: int = 10
    # Whole request cap (checked from Content-Length before the body is read).
    upload_max_request_bytes: int = 25 * 1024 * 1024
    quota_workspace_cv_uploads_per_month: int = 500
    pdf_max_pages: int = 10

    # --- Candidate CV coach (freemium) ---
    quota_coach_assessments_per_month: int = 5
    quota_coach_tailorings_per_month: int = 3
    coach_max_cvs: int = 10
    quota_cv_maker_per_day: int = 300
    quota_cv_wordings_per_month: int = 10

    # --- Messages from the Help page ---
    # Brevo > SMTP & API > API keys. Not the SMTP key that Supabase uses for sign-up emails.
    brevo_api_key: SecretStr = SecretStr("")
    # Without a key, development sends to this local test mailbox; production says it couldn't.
    mailpit_url: str = "http://127.0.0.1:54324"
    quota_contact_user_per_day: int = 5
    quota_contact_signed_in_per_day: int = 100
    quota_contact_signed_out_per_day: int = 40

    # --- Scoring cascade ---
    # T0: share of required skills that must appear in the CV to continue.
    t0_min_required_ratio: float = 0.5
    # T1: cosine similarity mapped to coverage between these (gemini-embedding-001, 768 d;
    # measured 2026-12-27: clear matches 0.63-0.73, unrelated 0.55-0.60).
    t1_sim_floor: float = 0.60
    t1_sim_full: float = 0.68
    # T1: below this match % a CV stops (filtered out) before any LLM call.
    t1_min_match_pct: float = 30.0
    # T3 (deep) runs only when the T2 quick score reaches this.
    t3_min_quick_score: float = 70.0
    # Optional paid-tier price estimate, USD per 1M tokens: {"model": [input, output]}.
    # Empty means $0 (the free tier); fill from Google's Gemini pricing page if billing.
    model_prices_usd_per_mtok: dict[str, list[float]] = Field(default_factory=dict)

    # --- Background worker (woken by Supabase pg_net / pg_cron) ---
    # Shared HMAC secret; the worker endpoint is disabled while this is empty.
    worker_secret: SecretStr = SecretStr("")
    # How long one wake-up keeps claiming work (pg_net waits up to 30 s for the reply).
    worker_time_budget_s: int = 20

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def jwt_issuer(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/auth/v1"

    @property
    def jwks_url(self) -> str:
        return f"{self.jwt_issuer}/.well-known/jwks.json"


@lru_cache
def get_settings() -> Settings:
    return Settings()
