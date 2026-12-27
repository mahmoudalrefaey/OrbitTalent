def test_health_ok(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "environment": "test", "llm_enabled": False}


def test_cors_allows_configured_origin_only(client):
    ok = client.options(
        "/api/health",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
    )
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    bad = client.options(
        "/api/health",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"},
    )
    assert "access-control-allow-origin" not in bad.headers


def test_security_headers(client):
    res = client.get("/api/health")
    h = res.headers
    assert h["x-content-type-options"] == "nosniff" and h["x-frame-options"] == "DENY"
    assert h["referrer-policy"] == "no-referrer" and h["cache-control"] == "no-store"
    assert "default-src 'none'" in h["content-security-policy"]
    assert "strict-transport-security" not in h  # only in production, behind HTTPS
    # Errors raised before routing (oversized body) carry them too.
    big = client.post("/api/hr/jobs", headers={"content-length": str(10**9)}, content=b"")
    assert big.status_code == 413 and big.headers["x-frame-options"] == "DENY"


def test_production_hides_docs_and_sends_hsts(monkeypatch):
    from fastapi.testclient import TestClient

    from app.core.config import get_settings
    from app.main import create_app

    monkeypatch.setattr(get_settings(), "environment", "production")
    with TestClient(create_app()) as c:
        assert c.get("/docs").status_code == 404 and c.get("/openapi.json").status_code == 404
        assert c.get("/api/health").headers["strict-transport-security"].startswith("max-age=")


def test_ready_checks_the_database(client, monkeypatch):
    assert client.get("/api/health/ready").json() == {"status": "ready"}

    from sqlalchemy.exc import OperationalError

    import app.routers.health as health

    class Down:
        def connect(self):
            raise OperationalError("select 1", {}, Exception("connection refused"))

    monkeypatch.setattr(health, "get_engine", lambda: Down())
    res = client.get("/api/health/ready")
    assert res.status_code == 503 and res.json() == {"detail": "Database unavailable."}


def test_json_log_lines():
    import json
    import logging

    from app.core.logging import JsonFormatter

    rec = logging.LogRecord("app.x", logging.WARNING, __file__, 1, "hi %s", ("there",), None)
    line = json.loads(JsonFormatter().format(rec))
    assert line["severity"] == "WARNING" and line["message"] == "hi there"
