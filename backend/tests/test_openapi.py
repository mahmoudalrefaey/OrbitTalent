from app.cli import OPENAPI_PATH, openapi_text


def test_committed_openapi_matches_the_app():
    """The frontend's types are generated from backend/openapi.json (audit ARCH-07).
    If this fails, run: uv run python -m app.cli export-openapi"""
    assert OPENAPI_PATH.read_text(encoding="utf-8") == openapi_text()
