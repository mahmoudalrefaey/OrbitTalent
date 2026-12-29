"""Candidate CV coach: CVs, assessments, tailoring, preview, export, re-assess, deletion and
isolation from HR workspaces."""

import io

import docx
import pymupdf
import pytest
from sqlalchemy import func, select

from app.core.db import get_sessionmaker
from app.models import (
    AICache,
    Assessment,
    CVChunk,
    CVDocument,
    Profile,
    QueueJob,
    QuotaCounter,
    TailoredCV,
    UsageRecord,
)
from app.services import worker
from app.services.coach import CoachReview
from app.services.criteria import _Extracted
from app.services.tailoring import spans
from app.services.tailoring.llm import TailorPlan
from app.services.worker_deps import WorkerDeps
from tests.conftest import auth, emailed_code, make_token
from tests.cvfiles import make_docx, make_pdf

pytestmark = pytest.mark.usefixtures("db_clean")

PDF = "application/pdf"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
JD = (
    "We are hiring a backend engineer. You will build Python APIs on PostgreSQL, run them on "
    "Terraform-managed infrastructure and stream events with Kafka. 4+ years experience."
)
EXTRACTED = {
    "required_skills": ["Python", "PostgreSQL", "Terraform"],
    "preferred_skills": ["Kafka"],
    "must_haves": [],
    "min_years": 4,
}
REVIEW = {
    "score": 72,
    "summary": "Strong Python and PostgreSQL background; Terraform isn't shown.",
    "verdicts": [{"requirement": "Python", "met": "yes", "evidence": "6 years of Python"}],
    "strengths": ["Python APIs"],
    "gaps": [{"requirement": "Terraform", "severity": "missing", "advice": "Learn the basics."}],
    "recommendations": [
        {
            "priority": "high",
            "title": "Lead your summary with Python",
            "detail": "Put Python first in the summary.",
            "requirement": "Python",
        }
    ],
}
SUMMARY = "Backend engineer with 6 years of Python and PostgreSQL experience building APIs."
GOOD = "Python backend engineer with 6 years of PostgreSQL experience building APIs."
PIPELINES = "Maintained Django apps and wrote data pipelines in Python."
FAKE = "Maintained Django apps and Terraform pipelines at Google in Python."


@pytest.fixture
def me():
    return auth(make_token(account_type="candidate"))


@pytest.fixture
def coach_llm(llm):
    llm.json_by_schema[_Extracted] = EXTRACTED
    llm.json_by_schema[CoachReview] = REVIEW
    return llm


def drain(storage, llm) -> int:
    n, _ = worker.drain(WorkerDeps(storage=storage, llm=llm), budget_s=30)
    return n


def plan_for(data: bytes, kind: str) -> dict:
    units = spans.units_for(data, kind)
    by_text = {u.text: u.id for u in units}
    return {
        "edits": [
            {
                "span_id": by_text[SUMMARY],
                "new_text": GOOD,
                "reason": "Leads with the job's main skill.",
                "requirement": "Python",
            },
            {
                "span_id": by_text[PIPELINES],
                "new_text": FAKE,
                "reason": "Mentions Terraform.",
                "requirement": "Terraform",
            },
            {"span_id": "nope", "new_text": "x", "reason": "", "requirement": ""},
        ]
    }


def upload_cv(client, headers, data=None, name="cv.pdf", mime=PDF, label=None):
    files = {"file": (name, data if data is not None else make_pdf(), mime)}
    form = {"label": label} if label else {}
    return client.post("/api/me/cvs", files=files, data=form, headers=headers)


def assessed(client, me, storage, llm, data=None, name="cv.pdf", mime=PDF) -> tuple[int, int]:
    res = upload_cv(client, me, data, name, mime, label="Main CV")
    assert res.status_code == 201, res.text
    cv = res.json()
    res = client.post(
        "/api/me/assessments",
        json={"cv_id": cv["id"], "job_title": "Backend engineer", "jd_text": JD},
        headers=me,
    )
    assert res.status_code == 202, res.text
    drain(storage, llm)
    return cv["id"], res.json()["id"]


def tailored(client, me, storage, llm, data=None, name="cv.pdf", mime=PDF, kind="pdf"):
    data = data if data is not None else make_pdf()
    _cv, aid = assessed(client, me, storage, llm, data, name, mime)
    llm.json_by_schema[TailorPlan] = plan_for(data, kind)
    res = client.post(f"/api/me/assessments/{aid}/tailor", headers=me)
    assert res.status_code == 202, res.text
    drain(storage, llm)
    t = client.get(f"/api/me/assessments/{aid}/tailored", headers=me).json()
    return aid, t


# ----------------------------------------------------------------------------- CVs


def test_cv_upload_parse_list_rename_download_delete(client, me, storage, coach_llm):
    res = upload_cv(client, me, label="  Main CV ")
    assert res.status_code == 201, res.text
    cv = res.json()
    assert cv["label"] == "Main CV" and cv["parse_status"] == "pending"
    assert all(p.startswith("u/") for p in storage.objects)
    drain(storage, coach_llm)
    detail = client.get(f"/api/me/cvs/{cv['id']}", headers=me).json()
    assert detail["parse_status"] == "parsed" and "Backend engineer" in detail["text"]
    assert [c["id"] for c in client.get("/api/me/cvs", headers=me).json()] == [cv["id"]]
    res = client.patch(f"/api/me/cvs/{cv['id']}", json={"label": "Fintech"}, headers=me)
    assert res.json()["label"] == "Fintech"
    res = client.get(f"/api/me/cvs/{cv['id']}/file", headers=me)
    assert res.status_code == 200 and res.content.startswith(b"%PDF")
    assert "attachment" in res.headers["content-disposition"]

    assert client.delete(f"/api/me/cvs/{cv['id']}", headers=me).status_code == 204
    drain(storage, coach_llm)
    assert storage.objects == {}
    with get_sessionmaker()() as s:
        assert s.scalar(select(func.count()).select_from(CVChunk)) == 0


def test_cv_rejects_bad_files_and_caps_count(client, me, monkeypatch):
    res = upload_cv(client, me, b"not a cv", name="x.txt", mime="text/plain")
    assert res.status_code == 422
    monkeypatch.setenv("COACH_MAX_CVS", "1")
    from app.core.config import get_settings

    get_settings.cache_clear()
    assert upload_cv(client, me).status_code == 201
    res = upload_cv(client, me, make_pdf(["Other CV", *(["line"] * 40)]))
    assert res.status_code == 409


# ----------------------------------------------------------------------------- assess


def test_assessment_end_to_end(client, me, storage, coach_llm):
    _cv, aid = assessed(client, me, storage, coach_llm)
    a = client.get(f"/api/me/assessments/{aid}", headers=me).json()
    assert a["status"] == "done", a["error"]
    assert a["criteria"]["required_skills"] == ["Python", "PostgreSQL", "Terraform"]
    assert {c["requirement"] for c in a["coverage"]} == {
        "Python",
        "PostgreSQL",
        "Terraform",
        "Kafka",
    }
    assert a["match_pct"] is not None and 0 < a["fit_score"] <= 100
    assert a["keywords"]["required_missing"] == ["Terraform"]
    assert a["quick"]["ats_score"] == 75
    assert a["review"]["gaps"][0]["requirement"] == "Terraform"
    assert a["review"]["recommendations"][0]["priority"] == "high"
    # Usage is attributed to the user, never to a workspace.
    with get_sessionmaker()() as s:
        purposes = s.scalars(select(UsageRecord.purpose).where(UsageRecord.workspace_id.is_(None)))
        assert {"coach_extract", "coach_quick", "coach_review"} <= set(purposes)
        assert (
            s.scalar(
                select(func.count())
                .select_from(UsageRecord)
                .where(UsageRecord.workspace_id.is_not(None))
            )
            == 0
        )


def test_assessment_ai_failure_fails_cleanly_and_retries(client, me, storage, coach_llm):
    coach_llm.fail = True
    cv = upload_cv(client, me).json()
    aid = client.post(
        "/api/me/assessments",
        json={"cv_id": cv["id"], "job_title": "Backend engineer", "jd_text": JD},
        headers=me,
    ).json()["id"]
    drain(storage, coach_llm)
    a = client.get(f"/api/me/assessments/{aid}", headers=me).json()
    assert a["status"] in ("pending", "processing") and a["waiting"]["reason"] == "ai_busy"
    listed = client.get("/api/me/assessments", headers=me).json()
    assert listed[0]["waiting"] == a["waiting"]
    from sqlalchemy import update

    for _ in range(6):
        drain(storage, coach_llm)
        with get_sessionmaker()() as s, s.begin():
            s.execute(update(QueueJob).values(run_after=func.now()))
    a = client.get(f"/api/me/assessments/{aid}", headers=me).json()
    assert a["status"] == "failed" and a["fit_score"] is None and a["error"]
    assert a["waiting"] is None
    coach_llm.fail = False
    assert client.post(f"/api/me/assessments/{aid}/retry", headers=me).status_code == 200
    drain(storage, coach_llm)
    assert client.get(f"/api/me/assessments/{aid}", headers=me).json()["status"] == "done"


def test_monthly_assessment_quota(client, me, storage, coach_llm, monkeypatch):
    monkeypatch.setenv("QUOTA_COACH_ASSESSMENTS_PER_MONTH", "1")
    from app.core.config import get_settings

    get_settings.cache_clear()
    cv = upload_cv(client, me).json()
    body = {"cv_id": cv["id"], "job_title": "Backend engineer", "jd_text": JD}
    assert client.post("/api/me/assessments", json=body, headers=me).status_code == 202
    res = client.post("/api/me/assessments", json=body, headers=me)
    assert res.status_code == 429 and "free assessments" in res.json()["detail"]
    usage = client.get("/api/me/coach/usage", headers=me).json()
    assert usage["assessments_used"] == 1 and usage["assessments_limit"] == 1


def test_assessment_validation(client, me):
    cv = upload_cv(client, me).json()
    res = client.post(
        "/api/me/assessments",
        json={"cv_id": cv["id"], "job_title": "Dev", "jd_text": "too short"},
        headers=me,
    )
    assert res.status_code == 422


# ----------------------------------------------------------------------------- tailor


def test_tailor_pdf_guardrail_preview_export_and_reassess(client, me, storage, coach_llm):
    aid, t = tailored(client, me, storage, coach_llm)
    assert t["status"] == "ready", t["error"]
    edits = {e["original"]: e for e in t["edits"]}
    assert set(edits) == {SUMMARY, PIPELINES}  # unknown span ignored
    good, fake = edits[SUMMARY], edits[PIPELINES]
    assert good["status"] == "proposed" and good["problems"] == []
    assert good["reason"] and good["requirement"] == "Python"
    # The guardrail blocks invented names and claimed skills.
    assert fake["status"] == "blocked"
    assert any("Google" in p for p in fake["problems"])
    assert any("Terraform" in p for p in fake["problems"])
    tid = t["id"]
    base = f"/api/me/tailored/{tid}"
    assert (
        client.patch(
            f"{base}/edits/{fake['id']}", json={"action": "accept"}, headers=me
        ).status_code
        == 409
    )
    # Nothing accepted yet: re-assess is refused.
    assert client.post(f"{base}/reassess", headers=me).status_code == 409

    res = client.patch(f"{base}/edits/{good['id']}", json={"action": "accept"}, headers=me)
    assert res.status_code == 200
    # The person may rewrite the blocked one in their own words (warnings only, must fit).
    own = "Maintained Django apps and wrote Python data pipelines."
    res = client.patch(
        f"{base}/edits/{fake['id']}", json={"action": "edit", "text": own}, headers=me
    )
    assert res.status_code == 200, res.text
    e = next(x for x in res.json()["edits"] if x["id"] == fake["id"])
    assert e["status"] == "accepted" and e["custom"] and e["text"] == own
    too_long = "x " * 200
    res = client.patch(
        f"{base}/edits/{fake['id']}", json={"action": "edit", "text": too_long}, headers=me
    )
    assert res.status_code == 422

    # Preview: page images and highlight boxes for each change.
    pv = client.get(f"{base}/preview?version=original", headers=me).json()
    assert len(pv["pages"]) == 1 and {h["edit_id"] for h in pv["highlights"]} == {
        good["id"],
        fake["id"],
    }
    assert all(len(h["rects"][0]) == 4 for h in pv["highlights"])
    pv = client.get(f"{base}/preview?version=tailored", headers=me).json()
    assert len(pv["highlights"]) == 2
    png = client.get(f"{base}/preview/0.png?version=tailored", headers=me)
    assert png.status_code == 200 and png.content.startswith(b"\x89PNG")
    assert client.get(f"{base}/preview/5.png", headers=me).status_code == 404

    # Export: the CV with only accepted edits, nothing else changed.
    res = client.get(f"{base}/export?format=pdf", headers=me)
    assert res.status_code == 200 and "(tailored).pdf" in res.headers["content-disposition"]
    with pymupdf.open(stream=res.content, filetype="pdf") as doc:
        out = spans.norm(doc[0].get_text())
        annots = list(doc[0].annots())
    assert GOOD in out and own in out and SUMMARY not in out
    assert "Senior Engineer, Acme GmbH, 2021-2025" in out and "Jane Doe" in out
    assert annots == []  # no highlight marks in the exported file
    assert client.get(f"{base}/export?format=docx", headers=me).status_code == 409

    # Re-assess the tailored version against the same requirements.
    res = client.post(f"{base}/reassess", headers=me)
    assert res.status_code == 202, res.text
    new = res.json()
    assert new["parent_id"] == aid and new["cv_document_id"] != t["source_document_id"]
    drain(storage, coach_llm)
    detail = client.get(f"/api/me/assessments/{new['id']}", headers=me).json()
    assert detail["status"] == "done" and detail["parent_fit_score"] is not None
    cvs = client.get("/api/me/cvs", headers=me).json()
    assert any(c["derived_from_id"] == t["source_document_id"] for c in cvs)
    # Requirements were copied, so extraction ran once for both assessments.
    assert sum(c["schema"] is _Extracted for c in coach_llm.json_calls) == 1


def test_tailor_needs_done_assessment_and_quota(client, me, storage, coach_llm, monkeypatch):
    cv = upload_cv(client, me).json()
    aid = client.post(
        "/api/me/assessments",
        json={"cv_id": cv["id"], "job_title": "Backend engineer", "jd_text": JD},
        headers=me,
    ).json()["id"]
    assert client.post(f"/api/me/assessments/{aid}/tailor", headers=me).status_code == 409
    drain(storage, coach_llm)
    coach_llm.json_by_schema[TailorPlan] = plan_for(make_pdf(), "pdf")
    monkeypatch.setenv("QUOTA_COACH_TAILORINGS_PER_MONTH", "1")
    from app.core.config import get_settings

    get_settings.cache_clear()
    assert client.post(f"/api/me/assessments/{aid}/tailor", headers=me).status_code == 202
    assert client.post(f"/api/me/assessments/{aid}/tailor", headers=me).status_code == 409


def test_tailor_docx_keeps_formatting(client, me, storage, coach_llm, monkeypatch):
    data = make_docx()
    _aid, t = tailored(client, me, storage, coach_llm, data, "cv.docx", DOCX, kind="docx")
    assert t["status"] == "ready" and t["kind"] == "docx"
    good = next(e for e in t["edits"] if e["original"] == SUMMARY)
    base = f"/api/me/tailored/{t['id']}"
    client.patch(f"{base}/edits/{good['id']}", json={"action": "accept"}, headers=me)
    res = client.get(f"{base}/export?format=docx", headers=me)
    assert res.status_code == 200
    out = docx.Document(io.BytesIO(res.content))
    texts = [p.text for p in out.paragraphs]
    assert GOOD in texts and SUMMARY not in texts
    assert texts.index(GOOD) == [p.text for p in docx.Document(io.BytesIO(data)).paragraphs].index(
        SUMMARY
    )
    # Without LibreOffice, PDF output says so plainly instead of failing obscurely.
    monkeypatch.setattr("app.services.convert.soffice", lambda: None)
    res = client.get(f"{base}/export?format=pdf", headers=me)
    assert res.status_code == 503 and "LibreOffice" in res.json()["detail"]


# ----------------------------------------------------------------------------- isolation


def test_isolation_between_users_and_account_types(client, me, storage, coach_llm):
    _aid, t = tailored(client, me, storage, coach_llm)
    other = auth(make_token(account_type="candidate"))
    hr = auth(make_token(account_type="hr"))
    cv_id, aid, tid = t["source_document_id"], t["assessment_id"], t["id"]
    for method, url in [
        ("GET", f"/api/me/cvs/{cv_id}"),
        ("GET", f"/api/me/cvs/{cv_id}/file"),
        ("DELETE", f"/api/me/cvs/{cv_id}"),
        ("GET", f"/api/me/assessments/{aid}"),
        ("POST", f"/api/me/assessments/{aid}/tailor"),
        ("DELETE", f"/api/me/assessments/{aid}"),
        ("GET", f"/api/me/tailored/{tid}"),
        ("GET", f"/api/me/tailored/{tid}/preview"),
        ("GET", f"/api/me/tailored/{tid}/preview/0.png"),
        ("GET", f"/api/me/tailored/{tid}/export"),
        ("POST", f"/api/me/tailored/{tid}/reassess"),
    ]:
        assert client.request(method, url, headers=other).status_code == 404, url
        assert client.request(method, url, headers=hr).status_code == 403, url
    res = client.patch(f"/api/me/tailored/{tid}/edits/e1", json={"action": "accept"}, headers=other)
    assert res.status_code == 404
    res = client.post(
        "/api/me/assessments",
        json={"cv_id": cv_id, "job_title": "Backend engineer", "jd_text": JD},
        headers=other,
    )
    assert res.status_code == 404
    assert client.get("/api/me/cvs", headers=other).json() == []
    assert client.get("/api/hr/jobs", headers=me).status_code == 403


def test_coach_cv_never_reaches_hr_search(client, me, storage, coach_llm):
    assessed(client, me, storage, coach_llm)
    hr = auth(make_token(account_type="hr"))
    for body in ({"query": "Python PostgreSQL backend"}, {}, {"skills": ["Python"]}):
        res = client.post("/api/hr/candidates/search", json=body, headers=hr)
        assert res.status_code == 200 and res.json()["total"] == 0
    assert client.get("/api/hr/analytics/overview", headers=hr).status_code == 200


# ----------------------------------------------------------------------------- deletion


def _counts(user_id):
    with get_sessionmaker()() as s:
        owned = (
            s.scalar(select(func.count()).select_from(CVDocument)),
            s.scalar(select(func.count()).select_from(CVChunk)),
            s.scalar(select(func.count()).select_from(Assessment)),
            s.scalar(select(func.count()).select_from(TailoredCV)),
            s.scalar(select(func.count()).select_from(AICache)),
            s.scalar(select(func.count()).select_from(UsageRecord)),
            s.scalar(
                select(func.count()).select_from(QuotaCounter).where(QuotaCounter.scope == "user")
            ),
            s.scalar(select(func.count()).select_from(Profile)),
        )
    return owned


def test_delete_account_removes_everything(client, storage, coach_llm, auth_admin):
    me = auth(make_token(account_type="candidate", amr=emailed_code()))
    tailored(client, me, storage, coach_llm)
    uid = client.get("/api/me", headers=me).json()["user_id"]
    assert all(_counts(uid))
    auth_admin.fail_delete = True
    assert client.delete("/api/me/account", headers=me).status_code == 503
    assert all(_counts(uid))  # nothing removed when the sign-in can't be deleted
    auth_admin.fail_delete = False
    assert client.delete("/api/me/account", headers=me).status_code == 204
    assert [str(u) for u in auth_admin.deleted] == [uid]
    assert _counts(uid) == (0, 0, 0, 0, 0, 0, 0, 0)
    drain(storage, coach_llm)
    assert storage.objects == {}


def test_tailoring_shows_when_it_waits_for_the_ai(client, me, storage, coach_llm):
    _cv, aid = assessed(client, me, storage, coach_llm)
    coach_llm.fail = True
    tid = client.post(f"/api/me/assessments/{aid}/tailor", headers=me).json()["id"]
    drain(storage, coach_llm)
    for url in (f"/api/me/tailored/{tid}", f"/api/me/assessments/{aid}/tailored"):
        waiting = client.get(url, headers=me).json()["waiting"]
        assert waiting["reason"] == "ai_busy" and waiting["attempt"] == 1, url
