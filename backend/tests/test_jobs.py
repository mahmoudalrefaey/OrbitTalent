import pytest
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.db import get_sessionmaker
from app.models import JobCriteria, JobRequirement, QuotaCounter, UsageRecord
from tests.conftest import auth, make_token

pytestmark = pytest.mark.usefixtures("db_clean")

JD = "We need a backend engineer. Required: Python, PostgreSQL. Nice to have: Kubernetes."
EXTRACTED = {
    "required_skills": ["Python", " python ", "PostgreSQL"],
    "preferred_skills": ["Kubernetes", "Python"],
    "must_haves": ["EU work authorization"],
    "min_years": 3,
    "min_degree": "Bachelor's",
}
CRITERIA = {
    "required_skills": ["Python", "PostgreSQL"],
    "preferred_skills": ["Kubernetes"],
    "must_haves": ["EU work authorization"],
    "min_years": 3,
}


@pytest.fixture
def hr():
    return auth(make_token(account_type="hr", email="lina@acme.example"))


def _create(client, headers, title="Backend Engineer", jd=JD):
    res = client.post("/api/hr/jobs", json={"title": title, "jd_text": jd}, headers=headers)
    assert res.status_code == 201, res.text
    return res.json()


def _count(model, **where) -> int:
    with get_sessionmaker()() as s:
        q = select(func.count()).select_from(model)
        for k, v in where.items():
            q = q.where(getattr(model, k) == v)
        return s.scalar(q)


def test_create_list_read(client, hr):
    job = _create(client, hr)
    assert job["status"] == "draft" and job["candidate_count"] == 0
    assert job["created_at"].endswith(("+00:00", "Z"))  # timezone-aware (audit fix)
    assert [j["id"] for j in client.get("/api/hr/jobs", headers=hr).json()] == [job["id"]]
    detail = client.get(f"/api/hr/jobs/{job['id']}", headers=hr).json()
    assert detail["criteria"] is None and detail["title"] == "Backend Engineer"


@pytest.mark.parametrize(
    "body",
    [
        {"title": "", "jd_text": JD},
        {"title": "x" * 201, "jd_text": JD},  # long titles are a clean 422, not a 500
        {"title": "Ok", "jd_text": ""},
        {"title": "Ok", "jd_text": "x" * 50_001},
    ],
)
def test_create_validation(client, hr, body):
    assert client.post("/api/hr/jobs", json=body, headers=hr).status_code == 422


def test_other_workspaces_cannot_touch_a_job(client, hr):
    job = _create(client, hr)
    other = auth(make_token(account_type="hr", email="b@globex.example"))
    jid = job["id"]
    assert client.get("/api/hr/jobs", headers=other).json() == []
    assert client.get(f"/api/hr/jobs/{jid}", headers=other).status_code == 404
    assert (
        client.patch(f"/api/hr/jobs/{jid}", json={"title": "x"}, headers=other).status_code == 404
    )
    assert (
        client.post(f"/api/hr/jobs/{jid}/extract-criteria", json={}, headers=other).status_code
        == 404
    )
    assert (
        client.put(f"/api/hr/jobs/{jid}/criteria", json=CRITERIA, headers=other).status_code == 404
    )
    assert client.delete(f"/api/hr/jobs/{jid}", headers=other).status_code == 404
    assert client.get(f"/api/hr/jobs/{jid}", headers=hr).status_code == 200


def test_candidates_cannot_use_job_routes(client):
    cand = auth(make_token(account_type="candidate"))
    assert client.get("/api/hr/jobs", headers=cand).status_code == 403


def test_extract_proposes_without_saving(client, hr, llm):
    job = _create(client, hr)
    llm.json_value = EXTRACTED
    res = client.post(f"/api/hr/jobs/{job['id']}/extract-criteria", json={}, headers=hr)
    assert res.status_code == 200, res.text
    p = res.json()
    assert p["required_skills"] == ["Python", "PostgreSQL"]  # de-duplicated
    assert p["preferred_skills"] == ["Kubernetes"]  # required skills removed from preferred
    assert p["min_years"] == 3 and p["min_degree"] == "Bachelor's" and p["model"] == "fake-flash"
    assert "<job_description>" in llm.json_calls[0]["prompt"]
    # Nothing persisted; job is still a draft.
    assert client.get(f"/api/hr/jobs/{job['id']}", headers=hr).json()["criteria"] is None
    assert _count(UsageRecord, purpose="extract_criteria") == 1


def test_extract_uses_override_text(client, hr, llm):
    job = _create(client, hr)
    client.post(
        f"/api/hr/jobs/{job['id']}/extract-criteria", json={"jd_text": "Rust only"}, headers=hr
    )
    assert "Rust only" in llm.json_calls[0]["prompt"]


def test_extract_failure_keeps_saved_criteria_and_refunds_quota(client, hr, llm):
    job = _create(client, hr)
    assert (
        client.put(f"/api/hr/jobs/{job['id']}/criteria", json=CRITERIA, headers=hr).status_code
        == 200
    )
    llm.fail = True
    res = client.post(f"/api/hr/jobs/{job['id']}/extract-criteria", json={}, headers=hr)
    assert res.status_code == 503
    assert "busy" in res.json()["detail"]
    saved = client.get(f"/api/hr/jobs/{job['id']}", headers=hr).json()["criteria"]
    assert saved["required_skills"] == ["Python", "PostgreSQL"]
    with get_sessionmaker()() as s:
        used = s.scalars(select(QuotaCounter.used).where(QuotaCounter.metric == "ai_calls")).all()
    # Only the successful embedding call during the save counts; the failed extract was refunded.
    assert used and set(used) == {1}


def test_extract_is_rate_limited_per_minute(client, hr, monkeypatch):
    monkeypatch.setenv("RATE_EXTRACT_PER_MINUTE", "2")
    get_settings.cache_clear()
    job = _create(client, hr)
    url = f"/api/hr/jobs/{job['id']}/extract-criteria"
    codes = [client.post(url, json={}, headers=hr).status_code for _ in range(3)]
    assert codes == [200, 200, 429]
    get_settings.cache_clear()


def test_workspace_daily_allowance(client, hr, monkeypatch):
    monkeypatch.setenv("QUOTA_WORKSPACE_AI_CALLS_PER_DAY", "1")
    get_settings.cache_clear()
    job = _create(client, hr)
    url = f"/api/hr/jobs/{job['id']}/extract-criteria"
    assert client.post(url, json={}, headers=hr).status_code == 200
    res = client.post(url, json={}, headers=hr)
    assert res.status_code == 429 and "workspace" in res.json()["detail"]
    get_settings.cache_clear()


def test_save_criteria_builds_requirements_and_opens_job(client, hr, llm):
    job = _create(client, hr)
    body = {**CRITERIA, "required_skills": ["  Python ", "python", "PostgreSQL", ""]}
    res = client.put(f"/api/hr/jobs/{job['id']}/criteria", json=body, headers=hr)
    assert res.status_code == 200, res.text
    assert res.json()["required_skills"] == ["Python", "PostgreSQL"]
    assert res.json()["weights"]["required_skills"] == 0.5  # defaults filled in
    assert client.get(f"/api/hr/jobs/{job['id']}", headers=hr).json()["status"] == "ready"
    with get_sessionmaker()() as s:
        reqs = s.scalars(select(JobRequirement).order_by(JobRequirement.position)).all()
    assert [(r.kind, r.text) for r in reqs] == [
        ("required_skill", "Python"),
        ("required_skill", "PostgreSQL"),
        ("must_have", "EU work authorization"),
        ("preferred_skill", "Kubernetes"),
    ]
    assert all(r.embedding is not None and r.embedding_model == "fake-embedding" for r in reqs)


def test_resave_only_embeds_changed_requirements(client, hr, llm):
    job = _create(client, hr)
    url = f"/api/hr/jobs/{job['id']}/criteria"
    client.put(url, json=CRITERIA, headers=hr)
    llm.embedded.clear()
    client.put(url, json={**CRITERIA, "preferred_skills": ["Kubernetes", "Terraform"]}, headers=hr)
    assert llm.embedded == ["Terraform"]


def test_save_succeeds_when_embedding_is_down(client, hr, llm):
    llm.embed_fail = True
    job = _create(client, hr)
    res = client.put(f"/api/hr/jobs/{job['id']}/criteria", json=CRITERIA, headers=hr)
    assert res.status_code == 200
    assert _count(JobRequirement) == 4
    with get_sessionmaker()() as s:
        assert (
            s.scalar(
                select(func.count())
                .select_from(JobRequirement)
                .where(JobRequirement.embedding.is_not(None))
            )
            == 0
        )
        assert s.scalar(select(func.coalesce(func.sum(QuotaCounter.used), 0))) == 0  # refunded


@pytest.mark.parametrize(
    "body",
    [
        {"required_skills": [], "preferred_skills": [], "must_haves": []},
        {**CRITERIA, "min_years": -1},
        {**CRITERIA, "min_experience": 5, "max_experience": 2},
        {**CRITERIA, "weights": {"required_skills": 3}},
    ],
)
def test_save_criteria_validation(client, hr, body):
    job = _create(client, hr)
    assert (
        client.put(f"/api/hr/jobs/{job['id']}/criteria", json=body, headers=hr).status_code == 422
    )


def test_status_transitions(client, hr):
    job = _create(client, hr)
    url = f"/api/hr/jobs/{job['id']}"
    assert client.patch(url, json={"status": "ready"}, headers=hr).status_code == 409  # no criteria
    client.put(f"{url}/criteria", json=CRITERIA, headers=hr)
    assert client.patch(url, json={"status": "archived"}, headers=hr).json()["status"] == "archived"
    assert client.put(f"{url}/criteria", json=CRITERIA, headers=hr).status_code == 409
    assert client.patch(url, json={"status": "draft"}, headers=hr).status_code == 409
    assert client.patch(url, json={"status": "ready"}, headers=hr).json()["status"] == "ready"


def test_delete_removes_job_and_children(client, hr):
    job = _create(client, hr)
    client.put(f"/api/hr/jobs/{job['id']}/criteria", json=CRITERIA, headers=hr)
    assert client.delete(f"/api/hr/jobs/{job['id']}", headers=hr).status_code == 204
    assert client.get(f"/api/hr/jobs/{job['id']}", headers=hr).status_code == 404
    assert _count(JobCriteria) == 0 and _count(JobRequirement) == 0
