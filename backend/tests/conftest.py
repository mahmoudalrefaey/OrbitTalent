"""Tests pin their own settings so they never depend on a developer's .env (audit BUG-14)."""

import os

os.environ["ENVIRONMENT"] = "test"
os.environ["CORS_ORIGINS"] = '["http://localhost:5173"]'

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402


@pytest.fixture
def client() -> TestClient:
    get_settings.cache_clear()
    from app.main import create_app

    return TestClient(create_app())
