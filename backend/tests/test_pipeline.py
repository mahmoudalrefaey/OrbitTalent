import pytest
from sqlalchemy import insert

from app.core.db import get_sessionmaker
from app.models import AutomationRule
from app.services.cascade.llm_tiers import QuickScore
from tests.conftest import QUICK_DEFAULT, auth, make_token
from tests.cvfiles import make_pdf
from tests.test_candidates import PDF, drain, ready_job, upload
from tests.test_cascade import EU_BACKEND

pytestmark = pytest.mark.usefixtures("db_clean")


@pytest.fixture
def hr():
    return auth(make_token(account_type="hr"))


def _one(client, hr, job_id, lines=EU_BACKEND, name="cv.pdf"):
    return upload(client, hr, job_id, (name, make_pdf(lines), PDF)).json()["created"][0]["id"]


def _get(client, hr, cid):
    return client.get(f"/api/hr/candidates/{cid}", headers=hr).json()


def _stage(client, hr, cid, stage, **kw):
    return client.patch(f"/api/hr/candidates/{cid}/stage", json={"stage": stage, **kw}, headers=hr)


def test_stage_moves_and_history(client, hr, storage, llm):
    job_id = ready_job(client, hr)
    cid = _one(client, hr, job_id)
    drain(storage, llm)
    assert _get(client, hr, cid)["stage"] == "ai_screened"
    assert _stage(client, hr, cid, "interview_scheduled", reason="Strong fit").status_code == 200
    res = _stage(client, hr, cid, "rejected")
    assert res.json()["rejection_reason"] == "recruiter_decision"
    res = _stage(client, hr, cid, "qualified", reason="Reopened")  # reopen clears the reason
    assert res.status_code == 200 and res.json()["rejection_reason"] is None
    _stage(client, hr, cid, "hired")
    bad = _stage(client, hr, cid, "new")
    assert bad.status_code == 409 and "Can't move" in bad.json()["detail"]
    hist = client.get(f"/api/hr/candidates/{cid}/history", headers=hr).json()
    assert [(h["from_stage"], h["to_stage"]) for h in hist] == [
        (None, "new"),
        ("new", "ai_screened"),
        ("ai_screened", "interview_scheduled"),
        ("interview_scheduled", "rejected"),
        ("rejected", "qualified"),
        ("qualified", "hired"),
    ]
    assert hist[0]["reason"] == "CV uploaded" and hist[0]["by_user_id"]
    assert hist[1]["by_user_id"] is None  # done by the system
    assert hist[3]["rejection_reason"] == "recruiter_decision"
    assert hist[0]["at"].endswith(("Z", "+00:00"))


def test_same_stage_is_a_no_op(client, hr):
    cid = _one(client, hr, ready_job(client, hr))
    assert _stage(client, hr, cid, "new").status_code == 200
    assert len(client.get(f"/api/hr/candidates/{cid}/history", headers=hr).json()) == 1


def test_patch_edits_profile_never_scores(client, hr, storage, llm):
    cid = _one(client, hr, ready_job(client, hr))
    drain(storage, llm)
    before = _get(client, hr, cid)
    res = client.patch(
        f"/api/hr/candidates/{cid}",
        headers=hr,
        json={"city": "Munich", "languages": ["English"], "overall_score": 100},
    )
    assert res.status_code == 200
    after = res.json()
    assert after["city"] == "Munich" and after["languages"] == ["English"]
    assert after["overall_score"] == before["overall_score"]
    assert (
        client.patch(
            f"/api/hr/candidates/{cid}", headers=hr, json={"experience_years": -1}
        ).status_code
        == 422
    )


def test_bulk_actions(client, hr):
    job_id = ready_job(client, hr)
    ids = [_one(client, hr, job_id, [*EU_BACKEND, str(i)], f"{i}.pdf") for i in range(3)]
    other_hr = auth(make_token(account_type="hr"))
    other = _one(client, other_hr, ready_job(client, other_hr))
    res = client.post(
        "/api/hr/candidates/bulk",
        headers=hr,
        json={"candidate_ids": [*ids, other], "action": "shortlist"},
    ).json()
    assert res == {"action": "shortlist", "updated": 3, "skipped": [other], "candidates": None}
    res = client.post(
        "/api/hr/candidates/bulk",
        headers=hr,
        json={"candidate_ids": ids[:2], "action": "reject", "rejection_reason": "wrong_location"},
    ).json()
    assert res["updated"] == 2
    assert _get(client, hr, ids[0])["rejection_reason"] == "wrong_location"
    res = client.post(
        "/api/hr/candidates/bulk",
        headers=hr,
        json={"candidate_ids": ids, "action": "move_stage", "stage": "hired"},
    ).json()
    assert res["updated"] == 1 and sorted(res["skipped"]) == sorted(
        ids[:2]
    )  # rejected -> hired not allowed
    exp = client.post(
        "/api/hr/candidates/bulk", headers=hr, json={"candidate_ids": ids, "action": "export"}
    ).json()
    assert [c["id"] for c in exp["candidates"]] == ids
    assert (
        client.post(
            "/api/hr/candidates/bulk",
            headers=hr,
            json={"candidate_ids": ids, "action": "move_stage"},
        ).status_code
        == 422
    )


RULE = {
    "name": "Shortlist strong fits",
    "trigger_json": [{"field": "overall_score", "op": "gte", "value": "70"}],
    "action_json": {"type": "shortlist"},
}


@pytest.mark.parametrize(
    "bad",
    [
        {**RULE, "trigger_json": []},
        {**RULE, "trigger_json": [{"field": "password", "op": "eq", "value": "x"}]},
        {**RULE, "trigger_json": [{"field": "overall_score", "op": "like", "value": 1}]},
        {**RULE, "trigger_json": [{"field": "overall_score", "op": "gt", "value": "high"}]},
        {**RULE, "trigger_json": [{"field": "country", "op": "gt", "value": "DE"}]},
        {**RULE, "action_json": {"type": "move"}},
        {**RULE, "action_json": {"type": "delete"}},
        {**RULE, "name": "  "},
    ],
)
def test_rules_are_validated(client, hr, bad):
    assert client.post("/api/hr/automation-rules", json=bad, headers=hr).status_code == 422


def test_rule_crud_and_job_scoping(client, hr):
    job_id = ready_job(client, hr)
    other_hr = auth(make_token(account_type="hr"))
    other_job = ready_job(client, other_hr)
    assert (
        client.post(
            "/api/hr/automation-rules", headers=hr, json={**RULE, "job_id": other_job}
        ).status_code
        == 404
    )  # audit fix
    rule = client.post("/api/hr/automation-rules", headers=hr, json={**RULE, "job_id": job_id})
    assert rule.status_code == 201
    rid = rule.json()["id"]
    assert rule.json()["trigger_json"][0]["value"] == 70.0
    wide = client.post("/api/hr/automation-rules", headers=hr, json=RULE).json()
    assert {
        r["id"] for r in client.get(f"/api/hr/automation-rules?job_id={job_id}", headers=hr).json()
    } == {rid, wide["id"]}
    upd = client.put(
        f"/api/hr/automation-rules/{rid}",
        headers=hr,
        json={**RULE, "job_id": job_id, "enabled": False},
    ).json()
    assert upd["enabled"] is False
    assert (
        client.put(f"/api/hr/automation-rules/{rid}", headers=other_hr, json=RULE).status_code
        == 404
    )
    assert client.delete(f"/api/hr/automation-rules/{rid}", headers=other_hr).status_code == 404
    assert client.delete(f"/api/hr/automation-rules/{rid}", headers=hr).status_code == 204


def test_rules_run_after_scoring(client, hr, storage, llm):
    job_id = ready_job(client, hr)
    client.post("/api/hr/automation-rules", headers=hr, json={**RULE, "job_id": job_id})
    client.post(
        "/api/hr/automation-rules",
        headers=hr,
        json={
            "name": "Reject keyword misses",
            "job_id": job_id,
            "trigger_json": [{"field": "score_status", "op": "eq", "value": "filtered_out"}],
            "action_json": {"type": "reject", "reason": "missing_required_skills"},
        },
    )
    strong = _one(client, hr, job_id)
    chef = _one(client, hr, job_id, ["Chef", "Experience", "Head chef " * 40], "chef.pdf")
    drain(storage, llm)
    s = _get(client, hr, strong)
    assert s["stage"] == "shortlisted"
    c = _get(client, hr, chef)
    assert c["score_status"] == "filtered_out" and c["stage"] == "rejected"
    assert c["rejection_reason"] == "missing_required_skills"
    hist = client.get(f"/api/hr/candidates/{strong}/history", headers=hr).json()
    assert hist[-1]["reason"] == "Automation: Shortlist strong fits" and hist[-1]["rule_id"]


def test_missing_count_only_counts_required_skills(client, hr, storage, llm):
    """The AI lists "Terraform" as missing, but the role only requires Python (audit BUG-18)."""
    job_id = ready_job(client, hr)
    client.post(
        "/api/hr/automation-rules",
        headers=hr,
        json={
            "name": "Reject if a must-have is missing",
            "job_id": job_id,
            "trigger_json": [{"field": "missing_keywords", "op": "missing_count_gte", "value": 1}],
            "action_json": {"type": "reject", "reason": "missing_required_skills"},
        },
    )
    strong = _one(client, hr, job_id)
    drain(storage, llm)
    s = _get(client, hr, strong)
    assert "Terraform" in s["missing_keywords"] and s["stage"] != "rejected"

    from types import SimpleNamespace

    from app.services.automation import condition_holds

    cond = {"op": "missing_count_gte", "value": 2}
    c = SimpleNamespace(matched_keywords=["python"], missing_keywords=["Kafka", "AWS", "Go"])
    assert not condition_holds(c, cond, ["Python", "Go"])  # only Go is a missing must-have
    assert condition_holds(c, cond, ["Python", "Go", "Rust"])


def test_a_broken_rule_never_fails_scoring(client, hr, storage, llm):
    job_id = ready_job(client, hr)

    ws = client.get("/api/hr/workspace", headers=hr).json()["id"]
    with get_sessionmaker()() as s, s.begin():  # bypass validation: a corrupt stored rule
        s.execute(
            insert(AutomationRule).values(
                workspace_id=ws,
                job_id=job_id,
                name="broken",
                priority=10,
                trigger_json=[{"field": "overall_score", "op": "gte", "value": "abc"}],
                action_json={"type": "move", "stage": "nowhere"},
            )
        )
    client.post("/api/hr/automation-rules", headers=hr, json={**RULE, "job_id": job_id})
    cid = _one(client, hr, job_id)
    drain(storage, llm)
    c = _get(client, hr, cid)
    assert c["score_status"] == "scored" and c["stage"] == "shortlisted"


def test_apply_rules_to_existing_candidates(client, hr, storage, llm):
    job_id = ready_job(client, hr)
    llm.json_by_schema[QuickScore] = {**QUICK_DEFAULT, "score": 40}
    low = _one(client, hr, job_id)
    drain(storage, llm)
    rule = client.post(
        "/api/hr/automation-rules",
        headers=hr,
        json={
            "name": "Low fit",
            "job_id": job_id,
            "trigger_json": [{"field": "overall_score", "op": "lt", "value": 80}],
            "action_json": {"type": "reject", "reason": "low_ai_score"},
        },
    ).json()
    res = client.post(
        "/api/hr/automation-rules/apply",
        headers=hr,
        json={"job_id": job_id, "rule_ids": [rule["id"]]},
    ).json()
    assert res == {"applied": 1, "matched_candidate_ids": [low]}
    # Rejected is terminal for automation: running again changes nothing.
    again = client.post("/api/hr/automation-rules/apply", headers=hr, json={"job_id": job_id})
    assert again.json()["applied"] == 0
