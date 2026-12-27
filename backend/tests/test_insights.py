import csv
import io

import pytest
from sqlalchemy import select, update

from app.core.config import get_settings
from app.core.db import get_sessionmaker
from app.models import AICache, Candidate
from app.services.analytics import csv_cell, score_bucket, skill_gaps
from tests.conftest import auth, make_token
from tests.cvfiles import make_pdf
from tests.test_candidates import PDF, drain, ready_job, upload
from tests.test_cascade import EU_BACKEND

pytestmark = pytest.mark.usefixtures("db_clean")

DATA = [
    "Ana Lima",
    "Summary",
    "Data engineer building Kafka streaming pipelines in Python.",
    "Experience",
    "Data Engineer, Stream Co, 2019-2025",
    "Designed Kafka and Spark jobs processing billions of events; Python and PostgreSQL.",
    "Skills",
    "Python, Kafka, Spark, PostgreSQL, Airflow",
]


@pytest.fixture
def hr():
    return auth(make_token(account_type="hr"))


@pytest.fixture
def two(client, hr, storage, llm):
    job_id = ready_job(client, hr)
    a = upload(client, hr, job_id, ("backend.pdf", make_pdf(EU_BACKEND), PDF)).json()["created"][0][
        "id"
    ]
    b = upload(client, hr, job_id, ("data.pdf", make_pdf(DATA), PDF)).json()["created"][0]["id"]
    drain(storage, llm)
    with get_sessionmaker()() as s, s.begin():
        s.execute(
            update(Candidate)
            .where(Candidate.id == b)
            .values(
                country="Portugal", city="Lisbon", overall_score=100.0, languages=["Portuguese"]
            )
        )
    return job_id, a, b


def _search(client, hr, **body):
    res = client.post("/api/hr/candidates/search", json=body, headers=hr)
    assert res.status_code == 200, res.text
    return res.json()


def test_semantic_search_ranks_and_snippets(client, hr, two, monkeypatch):
    monkeypatch.setattr(get_settings(), "t1_sim_floor", 0.05)  # fake embeddings are coarse
    _, a, b = two
    res = _search(client, hr, query="Kafka streaming")
    assert res["mode"] == "semantic"
    assert res["results"][0]["id"] == b and "Kafka" in res["results"][0]["snippet"]
    assert res["results"][0]["relevance"] > 0
    with get_sessionmaker()() as s:  # the cached query vector belongs to the workspace
        owners = s.scalars(select(AICache.owner).where(AICache.purpose == "embed_query")).all()
    assert owners and all(o and o.startswith("ws:") for o in owners)


def test_keyword_fallback_when_ai_is_down(client, hr, two, llm):
    _, a, b = two
    llm.embed_fail = True
    res = _search(client, hr, query="kafka")
    assert res["mode"] == "keyword" and [r["id"] for r in res["results"]] == [b]


def test_filters(client, hr, two):
    job_id, a, b = two
    assert [r["id"] for r in _search(client, hr, country="portugal")["results"]] == [b]
    assert [r["id"] for r in _search(client, hr, skills=["Kafka"])["results"]] == [b]
    assert [r["id"] for r in _search(client, hr, languages=["portuguese"])["results"]] == [b]
    assert {r["id"] for r in _search(client, hr, skills=["Python"])["results"]} == {a, b}
    res = _search(client, hr, min_score=99)
    assert res["mode"] == "filters" and [r["id"] for r in res["results"]] == [b]
    page = _search(client, hr, limit=1, offset=1)
    assert page["total"] == 2 and len(page["results"]) == 1
    assert _search(client, hr, education="50%_\\")["total"] == 0  # LIKE wildcards escaped


def test_search_is_workspace_scoped(client, hr, two):
    other = auth(make_token(account_type="hr"))
    assert _search(client, other, query="kafka")["total"] == 0
    assert _search(client, other)["total"] == 0
    res = client.post("/api/hr/candidates/search", json={"job_id": two[0]}, headers=other)
    assert res.status_code == 404


def test_compare(client, hr, two):
    _, a, b = two
    res = client.get(f"/api/hr/candidates/compare?ids={a},{b}", headers=hr)
    assert res.status_code == 200
    assert [c["id"] for c in res.json()] == [a, b] and res.json()[0]["coverage"]
    assert client.get(f"/api/hr/candidates/compare?ids={a}", headers=hr).status_code == 422
    assert client.get("/api/hr/candidates/compare?ids=x,y", headers=hr).status_code == 422
    other = auth(make_token(account_type="hr"))
    assert client.get(f"/api/hr/candidates/compare?ids={a},{b}", headers=other).json() == []


def test_job_analytics_and_funnel(client, hr, two):
    job_id, a, b = two
    for stage in ("qualified", "interview_scheduled", "rejected"):
        client.patch(f"/api/hr/candidates/{a}/stage", json={"stage": stage}, headers=hr)
    an = client.get(f"/api/hr/jobs/{job_id}/analytics", headers=hr).json()
    assert an["total"] == 2 and an["scored"] == 2 and an["pending"] == 0
    funnel = {f["stage"]: f["count"] for f in an["funnel"]}
    # The rejected candidate still counts for the stages they reached (audit fix).
    assert funnel["new"] == 2 and funnel["ai_screened"] == 2
    assert funnel["interview_scheduled"] == 1 and funnel["hired"] == 0
    assert an["funnel"][0]["conversion_from_prev"] is None
    assert an["score_distribution"]["90-100"] >= 1  # a score of 100 lands in the last bucket
    assert an["rejection_reasons"] == {"recruiter_decision": 1}
    assert an["tier_distribution"] == {"3": 2} and an["by_country"] == {"Portugal": 1, "Germany": 1}
    other = auth(make_token(account_type="hr"))
    assert client.get(f"/api/hr/jobs/{job_id}/analytics", headers=other).status_code == 404


def test_overview(client, hr, two):
    ov = client.get("/api/hr/analytics/overview", headers=hr).json()
    assert ov["total_jobs"] == 1 and ov["active_jobs"] == 1 and ov["total_candidates"] == 2
    assert ov["jobs"][0]["total_candidates"] == 2
    assert ov["top_missing_skills"][0]["keyword"] == "Terraform"


def test_skill_gaps_mark_must_haves():
    from types import SimpleNamespace as C

    cands = [
        C(id=1, score_status="scored", missing_keywords=["kafka", "Go"]),
        C(id=2, score_status="scored", missing_keywords=["Kafka"]),
        C(id=3, score_status="pending", missing_keywords=["Go"]),  # not finished: ignored
    ]
    gaps = skill_gaps(cands, ["Go", "Python"], ["Kafka", "go"])
    assert [(g.keyword, g.required, g.count, g.pct) for g in gaps] == [
        ("Kafka", False, 2, 100.0),
        ("Go", True, 1, 50.0),  # listed as both: counted once, as a must-have
    ]


def test_score_buckets():
    assert score_bucket(0) == "0-10" and score_bucket(9.9) == "0-10"
    assert score_bucket(10) == "10-20" and score_bucket(100) == "90-100"


@pytest.mark.parametrize("raw", ['=HYPERLINK("x")', "+1", "-2+3", "@SUM(A1)", "\tx"])
def test_csv_cells_defuse_formulas(raw):
    assert csv_cell(raw) == "'" + raw


def test_csv_export(client, hr, storage, llm):
    job_id = ready_job(client, hr)
    upload(client, hr, job_id, ("=cmd|calc!A0.pdf", make_pdf(EU_BACKEND), PDF))
    drain(storage, llm)
    res = client.get(f"/api/hr/jobs/{job_id}/analytics/export", headers=hr)
    assert res.status_code == 200 and res.headers["content-type"].startswith("text/csv")
    assert 'filename="Backend-candidates.csv"' in res.headers["content-disposition"]
    rows = list(csv.DictReader(io.StringIO(res.text)))
    assert rows[0]["filename"].startswith("'=cmd")
    assert rows[0]["languages"] == "English; German"
