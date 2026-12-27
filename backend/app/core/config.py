"""Application settings, read from environment variables (and a local .env in development)."""

from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: Literal["development", "test", "production"] = "development"

    # Browser origins allowed to call the API (JSON list in the env var).
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:5173"])

    # SQLAlchemy URL. Defaults to the local Supabase CLI database.
    database_url: str = "postgresql+psycopg://postgres:postgres@127.0.0.1:54322/postgres"

    # Supabase project (Auth, Storage). Defaults to the local Supabase CLI stack.
    supabase_url: str = "http://127.0.0.1:54321"
    # Server-only key for the Auth admin API and Storage. Never sent to the browser.
    supabase_secret_key: SecretStr = SecretStr("")
    jwt_audience: str = "authenticated"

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
