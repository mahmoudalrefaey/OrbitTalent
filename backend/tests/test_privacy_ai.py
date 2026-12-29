"""Runs the whole product on CVs with known private details and checks everything the AI is
sent. The fake AI records every prompt, every text for embedding and every attached file."""

import pytest
from sqlalchemy import select

from app.core.db import get_sessionmaker
from app.models import CVDocument
from app.services import worker
from app.services.cascade.llm_tiers import DeepEvaluation, QuickScore
from app.services.coach import CoachReview
from app.services.criteria import _Extracted
from app.services.tailoring import spans
from app.services.tailoring.llm import TailorPlan
from app.services.worker_deps import WorkerDeps
from tests.conftest import DEEP_DEFAULT, QUICK_DEFAULT, auth, make_token
from tests.cvfiles import make_docx, make_pdf, make_scanned_pdf
from tests.privacy_samples import SAMPLES
from tests.test_coach import EXTRACTED, REVIEW, assessed, upload_cv
from tests.test_privacy import leaks

pytestmark = pytest.mark.usefixtures("db_clean")

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
PDF = "application/pdf"
CVS = {s.id: s for s in SAMPLES}
BOTH = pytest.mark.parametrize(
    "sample", [CVS["english_classic"], CVS["arabic"]], ids=lambda s: s.id
)


@pytest.fixture
def me():
    return auth(make_token(account_type="candidate"))


@pytest.fixture
def hr():
    return auth(make_token(account_type="hr"))


@pytest.fixture
def coach_llm(llm):
    llm.json_by_schema[_Extracted] = EXTRACTED
    llm.json_by_schema[CoachReview] = REVIEW
    return llm


def docx_of(sample) -> bytes:
    return make_docx(sample.text.strip().split("\n"))


def drain(storage, llm) -> None:
    worker.drain(WorkerDeps(storage=storage, llm=llm), budget_s=30)


def sent(llm) -> str:
    assert not any(c.get("attachments") for c in llm.json_calls), "a file was sent to the AI"
    return "\n".join([c["prompt"] for c in llm.json_calls] + llm.embedded)


def hr_job(client, hr) -> int:
    job = client.post(
        "/api/hr/jobs", json={"title": "Backend", "jd_text": "Python role"}, headers=hr
    ).json()
    criteria = {"required_skills": ["Python"], "preferred_skills": [], "must_haves": []}
    assert client.put(f"/api/hr/jobs/{job['id']}/criteria", json=criteria, headers=hr).is_success
    return job["id"]


def hr_upload(client, hr, storage, llm, data: bytes, name: str, mime: str) -> dict:
    job_id = hr_job(client, hr)
    res = client.post(
        f"/api/hr/jobs/{job_id}/candidates", files=[("files", (name, data, mime))], headers=hr
    )
    assert res.status_code == 201, res.text
    drain(storage, llm)
    cid = res.json()["created"][0]["id"]
    return client.get(f"/api/hr/candidates/{cid}", headers=hr).json()


@BOTH
def test_a_job_seekers_cv_check_sends_no_private_details(client, me, storage, coach_llm, sample):
    _cv, aid = assessed(client, me, storage, coach_llm, docx_of(sample), "cv.docx", DOCX)
    a = client.get(f"/api/me/assessments/{aid}", headers=me).json()
    assert a["status"] == "done", a["error"]
    out = sent(coach_llm)
    assert len(coach_llm.json_calls) == 3 and "[name]" in out and "FastAPI" in out
    assert leaks(out, sample.hidden) == []


@BOTH
def test_scoring_for_a_hiring_team_sends_no_private_details(client, hr, storage, llm, sample):
    cand = hr_upload(client, hr, storage, llm, docx_of(sample), "cv.docx", DOCX)
    assert cand["score_status"] == "scored"
    out = sent(llm)
    assert len(llm.json_calls) == 2 and "[name]" in out and "FastAPI" in out
    assert leaks(out, sample.hidden) == []


@pytest.mark.parametrize("kind", ["pdf", "docx"])
def test_tailoring_sends_no_private_details_and_leaves_those_lines_alone(
    client, me, storage, coach_llm, kind
):
    sample = CVS["english_classic"]
    lines = sample.text.strip().split("\n")
    data = make_pdf(lines) if kind == "pdf" else make_docx(lines)
    mime = PDF if kind == "pdf" else DOCX
    # An assessment made before names were hidden can still mention one.
    review = {**REVIEW, "recommendations": [dict(REVIEW["recommendations"][0])]}
    review["recommendations"][0]["title"] = "Lead Nadia's summary with Python"
    coach_llm.json_by_schema[CoachReview] = review
    _cv, aid = assessed(client, me, storage, coach_llm, data, f"cv.{kind}", mime)

    units = {u.text: u.id for u in spans.units_for(data, kind)}
    own = next(t for t in units if t.startswith("Nadia is a backend"))
    other = next(t for t in units if t.startswith("Built FastAPI"))
    coach_llm.json_by_schema[TailorPlan] = {
        "edits": [
            {
                "span_id": units[own],
                "new_text": "[name] knows Python.",
                "reason": "",
                "requirement": "",
            },
            {
                "span_id": units[other],
                "new_text": "Built FastAPI services for 2M requests a day.",
                "reason": "Shorter.",
                "requirement": "Python",
            },
        ]
    }
    coach_llm.json_calls.clear()
    assert client.post(f"/api/me/assessments/{aid}/tailor", headers=me).status_code == 202
    drain(storage, coach_llm)
    t = client.get(f"/api/me/assessments/{aid}/tailored", headers=me).json()
    assert t["status"] == "ready", t["error"]
    out = sent(coach_llm)
    assert len(coach_llm.json_calls) == 1 and "FastAPI" in out
    assert leaks(out, sample.hidden) == []
    # The line with the name in it can't be rewritten, the other one can.
    assert [e["original"] for e in t["edits"]] == [other]


def test_what_people_see_keeps_the_real_details(client, me, storage, coach_llm):
    sample = CVS["english_classic"]
    cv, _aid = assessed(client, me, storage, coach_llm, docx_of(sample), "cv.docx", DOCX)
    text = client.get(f"/api/me/cvs/{cv}", headers=me).json()["text"]
    assert "Nadia Fathy Mansour" in text and "nadia.mansour91@gmail.com" in text
    with get_sessionmaker()() as s:
        assert "Hany Selim" in s.scalar(select(CVDocument.text))


def test_searching_for_a_person_doesnt_send_their_name(client, hr, storage, llm):
    sample = CVS["english_classic"]
    cand = hr_upload(client, hr, storage, llm, docx_of(sample), "cv.docx", DOCX)
    llm.embedded.clear()

    def search(q: str) -> list[int]:
        res = client.post("/api/hr/candidates/search", json={"query": q}, headers=hr)
        assert res.status_code == 200, res.text
        return [r["id"] for r in res.json()["results"]]

    assert search("Nadia Mansour") == [cand["id"]]
    assert search("nadia.mansour91@gmail.com") == [cand["id"]]
    search("01012345678")
    assert llm.embedded == []  # nothing left to look up by meaning
    search("mansour Python APIs")
    assert llm.embedded == ["Python APIs"]
    search("Kubernetes in Cairo")
    assert llm.embedded[-1] == "Kubernetes in Cairo"


def test_a_scanned_cv_is_refused_and_never_sent(client, me, hr, storage, coach_llm):
    cv = upload_cv(client, me, make_scanned_pdf()).json()
    drain(storage, coach_llm)
    mine = client.get(f"/api/me/cvs/{cv['id']}", headers=me).json()
    assert mine["parse_status"] == "failed"
    assert "Word" in mine["parse_error"] and "select" in mine["parse_error"]

    cand = hr_upload(client, hr, storage, coach_llm, make_scanned_pdf(), "scan.pdf", PDF)
    assert cand["score_status"] == "failed" and "select" in cand["error"]
    assert coach_llm.embedded == ["Python"]  # only the job's own requirement
    assert coach_llm.json_calls == []


def test_people_never_see_a_label(client, me, hr, storage, coach_llm):
    sample = CVS["english_classic"]
    quick = {**QUICK_DEFAULT, "ats_issues": ["Has placeholder tags", "Too short"]}
    coach_llm.json_by_schema[QuickScore] = {**quick, "reasoning": "[name] knows Python."}
    coach_llm.json_by_schema[DeepEvaluation] = {
        **DEEP_DEFAULT,
        "reasoning": "[name] is strong.",
        "strengths": ["[name] led a move"],
    }
    coach_llm.json_by_schema[CoachReview] = {**REVIEW, "summary": "[name], you fit well."}
    _cv, aid = assessed(client, me, storage, coach_llm, docx_of(sample), "cv.docx", DOCX)
    mine = client.get(f"/api/me/assessments/{aid}", headers=me).text
    assert "[name]" not in mine and "placeholder" not in mine and "Too short" in mine
    assert "Nadia Fathy Mansour, you fit well." in mine

    cand = hr_upload(client, hr, storage, coach_llm, docx_of(sample), "cv.docx", DOCX)
    assert cand["ats_issues"] == ["Too short"]
    assert cand["reasoning"] == "Nadia Fathy Mansour is strong."
    assert cand["evaluation"]["strengths"] == ["Nadia Fathy Mansour led a move"]
