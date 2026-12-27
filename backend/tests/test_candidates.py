import time

import pytest
from sqlalchemy import func, select, text, update

from app.core.db import get_sessionmaker
from app.models import Candidate, CVChunk, CVDocument, QueueJob, QuotaCounter, UsageRecord
from app.services import worker
from app.services.documents import Transcript
from app.services.worker_deps import WorkerDeps
from tests.conftest import auth, make_token
from tests.cvfiles import CV_LINES, make_docx, make_pdf, make_scanned_pdf

pytestmark = pytest.mark.usefixtures("db_clean")

PDF = "application/pdf"
SECRET = "test-worker-secret-0123456789abcdef"
CRITERIA = {"required_skills": ["Python"], "preferred_skills": [], "must_haves": []}


@pytest.fixture
def hr():
    return auth(make_token(account_type="hr"))


def ready_job(client, headers) -> int:
    job = client.post(
        "/api/hr/jobs", json={"title": "Backend", "jd_text": "Python role"}, headers=headers
    ).json()
    res = client.put(f"/api/hr/jobs/{job['id']}/criteria", json=CRITERIA, headers=headers)
    assert res.status_code == 200, res.text
    return job["id"]


def upload(client, headers, job_id, *files):
    return client.post(
        f"/api/hr/jobs/{job_id}/candidates",
        files=[("files", f) for f in files],
        headers=headers,
    )


def drain(storage, llm) -> int:
    n, _ = worker.drain(WorkerDeps(storage=storage, llm=llm), budget_s=30)
    return n


def queue_rows():
    with get_sessionmaker()() as s:
        return s.execute(
            select(QueueJob.kind, QueueJob.status, QueueJob.attempts).order_by(QueueJob.id)
        ).all()


def make_due():
    with get_sessionmaker()() as s, s.begin():
        s.execute(update(QueueJob).values(run_after=func.now()))


# ----------------------------------------------------------------------------- upload


def test_upload_parse_and_list(client, hr, storage, llm):
    job_id = ready_job(client, hr)
    res = upload(
        client,
        hr,
        job_id,
        ("jane.pdf", make_pdf(), PDF),
        ("C:\\Users\\x\\john.docx", make_docx(header="John Roe"), "application/octet-stream"),
    )
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["rejected"] == []
    assert [c["filename"] for c in body["created"]] == ["jane.pdf", "john.docx"]
    assert all(c["score_status"] == "pending" and c["stage"] == "new" for c in body["created"])
    assert len(storage.objects) == 2
    assert all(p.startswith("ws/") for p in storage.objects)
    # One statement queues the whole batch.
    assert queue_rows() == [("process_candidate", "queued", 0)] * 2

    assert drain(storage, llm) == 2
    assert queue_rows() == [("process_candidate", "done", 1)] * 2
    cid = body["created"][0]["id"]
    detail = client.get(f"/api/hr/candidates/{cid}", headers=hr).json()
    assert "FastAPI services" in detail["parsed_text"]
    with get_sessionmaker()() as s:
        sections = s.scalars(
            select(CVChunk.section).join(CVDocument).where(CVDocument.filename == "jane.pdf")
        ).all()
        assert set(sections) >= {"experience", "skills", "education"}
        assert s.scalar(select(Candidate.pipeline_step).where(Candidate.id == cid)) == "scored"

    res = client.get(f"/api/hr/jobs/{job_id}/candidates?limit=1", headers=hr)
    assert res.headers["X-Total-Count"] == "2" and len(res.json()) == 1
    assert client.get(f"/api/hr/jobs/{job_id}", headers=hr).json()["candidate_count"] == 2
    assert client.get("/api/hr/jobs", headers=hr).json()[0]["candidate_count"] == 2


def test_upload_rejects_bad_files_individually(client, hr, storage):
    job_id = ready_job(client, hr)
    pdf = make_pdf()
    res = upload(
        client,
        hr,
        job_id,
        ("ok.pdf", pdf, PDF),
        ("again.pdf", pdf, PDF),
        ("old.doc", b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\0" * 600, "application/msword"),
        ("fake.pdf", b"MZ\x90\x00 not a pdf", PDF),  # name and type lie; content decides
        ("big.pdf", b"%PDF-" + b"0" * (5 * 1024 * 1024), PDF),
    )
    assert res.status_code == 201
    body = res.json()
    assert [c["filename"] for c in body["created"]] == ["ok.pdf"]
    reasons = {r["filename"]: r["reason"] for r in body["rejected"]}
    assert "twice" in reasons["again.pdf"]
    assert "old Word .doc" in reasons["old.doc"]
    assert "Only PDF and DOCX" in reasons["fake.pdf"]
    assert "Larger than 5 MB" in reasons["big.pdf"]
    # Re-uploading the same CV to the same job is a duplicate.
    again = upload(client, hr, job_id, ("ok-copy.pdf", pdf, PDF)).json()
    assert (
        again["created"] == []
        and again["rejected"][0]["reason"] == "This CV is already in this job."
    )
    assert len(storage.objects) == 1


def test_upload_needs_a_ready_job(client, hr):
    draft = client.post("/api/hr/jobs", json={"title": "Draft", "jd_text": "x"}, headers=hr).json()[
        "id"
    ]
    res = upload(client, hr, draft, ("a.pdf", make_pdf(), PDF))
    assert res.status_code == 409 and "criteria" in res.json()["detail"]
    job_id = ready_job(client, hr)
    client.patch(f"/api/hr/jobs/{job_id}", json={"status": "archived"}, headers=hr)
    res = upload(client, hr, job_id, ("a.pdf", make_pdf(), PDF))
    assert res.status_code == 409 and "archived" in res.json()["detail"]


def test_upload_limits(client, hr, monkeypatch):
    job_id = ready_job(client, hr)
    files = [(f"{i}.pdf", make_pdf([*CV_LINES, str(i)]), PDF) for i in range(11)]
    assert upload(client, hr, job_id, *files).status_code == 422  # more than 10 files

    res = client.post(
        f"/api/hr/jobs/{job_id}/candidates",
        content=b"x",
        headers={
            **hr,
            "Content-Length": str(26 * 1024 * 1024),
            "Content-Type": "multipart/form-data; boundary=x",
        },
    )
    assert res.status_code == 413


def test_upload_quota_counts_uploads_not_live_candidates(client, hr, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "quota_workspace_cv_uploads_per_month", 2)
    job_id = ready_job(client, hr)
    first = upload(client, hr, job_id, ("1.pdf", make_pdf([*CV_LINES, "1"]), PDF)).json()
    client.delete(f"/api/hr/candidates/{first['created'][0]['id']}", headers=hr)
    # Deleting a CV does not give the upload back (audit fix).
    files = [(f"{i}.pdf", make_pdf([*CV_LINES, str(i)]), PDF) for i in (2, 3)]
    res = upload(client, hr, job_id, *files)
    assert res.status_code == 429 and "limit of 2" in res.json()["detail"]
    assert upload(client, hr, job_id, files[0]).status_code == 201


def test_storage_outage_refunds_and_saves_nothing(client, hr, storage):
    job_id = ready_job(client, hr)
    storage.fail = True
    res = upload(client, hr, job_id, ("a.pdf", make_pdf(), PDF))
    assert res.status_code == 503
    with get_sessionmaker()() as s:
        assert s.scalar(select(func.count()).select_from(Candidate)) == 0
        assert (
            s.scalar(select(func.sum(QuotaCounter.used)).where(QuotaCounter.metric == "cv_uploads"))
            == 0
        )


# ----------------------------------------------------------------------------- worker


def test_scanned_pdf_is_read_by_ai(client, hr, storage, llm):
    job_id = ready_job(client, hr)
    llm.json_value = Transcript(text="\n".join(CV_LINES))
    cid = upload(client, hr, job_id, ("scan.pdf", make_scanned_pdf(), PDF)).json()["created"][0][
        "id"
    ]
    drain(storage, llm)
    call = next(c for c in llm.json_calls if c["schema"] is Transcript)
    assert call["schema"] is Transcript and call["attachments"][0][1] == PDF
    with get_sessionmaker()() as s:
        doc = s.scalar(select(CVDocument))
        assert doc.text_source == "ai_read" and "Kubernetes" in doc.text
        assert s.scalar(select(UsageRecord.purpose).where(UsageRecord.purpose == "read_document"))
    assert client.get(f"/api/hr/candidates/{cid}", headers=hr).json()["score_status"] == "scored"


def test_unreadable_file_fails_with_reason_and_can_be_retried(client, hr, storage, llm):
    job_id = ready_job(client, hr)
    # Passes the quick upload check (PDF header) but is not a usable PDF.
    cid = upload(client, hr, job_id, ("broken.pdf", b"%PDF-1.7\n junk", PDF)).json()["created"][0][
        "id"
    ]
    drain(storage, llm)
    cand = client.get(f"/api/hr/candidates/{cid}", headers=hr).json()
    assert cand["score_status"] == "failed" and "couldn't open this PDF" in cand["error"]
    assert queue_rows() == [("process_candidate", "dead", 1)]

    res = client.post(f"/api/hr/candidates/{cid}/retry", headers=hr)
    assert res.status_code == 200 and res.json()["score_status"] == "pending"
    assert client.post(f"/api/hr/candidates/{cid}/retry", headers=hr).status_code == 409
    assert queue_rows()[-1] == ("process_candidate", "queued", 0)


def test_transient_errors_back_off_then_give_up(client, hr, storage, llm):
    job_id = ready_job(client, hr)
    cid = upload(client, hr, job_id, ("a.pdf", make_pdf(), PDF)).json()["created"][0]["id"]
    storage.fail = True
    assert drain(storage, llm) == 1
    assert queue_rows() == [("process_candidate", "queued", 1)]
    assert drain(storage, llm) == 0  # backing off, not due yet
    for _ in range(4):
        make_due()
        drain(storage, llm)
    assert queue_rows() == [("process_candidate", "dead", 5)]
    cand = client.get(f"/api/hr/candidates/{cid}", headers=hr).json()
    assert cand["score_status"] == "failed" and "Retry" in cand["error"]


def test_ai_unavailable_is_retried_never_scored(client, hr, storage, llm):
    job_id = ready_job(client, hr)
    llm.fail = True
    cid = upload(client, hr, job_id, ("scan.pdf", make_scanned_pdf(), PDF)).json()["created"][0][
        "id"
    ]
    drain(storage, llm)
    assert queue_rows() == [("process_candidate", "queued", 1)]
    cand = client.get(f"/api/hr/candidates/{cid}", headers=hr).json()
    assert cand["score_status"] == "pending"
    # The page can say the AI is busy and when the next try is, instead of just "pending".
    waiting = cand["waiting"]
    assert waiting["reason"] == "ai_busy"
    assert (waiting["attempt"], waiting["max_attempts"]) == (1, 5)
    assert waiting["retry_at"]
    listed = client.get(f"/api/hr/jobs/{job_id}/candidates", headers=hr).json()
    assert listed[0]["waiting"] == waiting

    llm.fail = False
    llm.json_value = Transcript(text="\n".join(CV_LINES))
    with get_sessionmaker()() as s, s.begin():
        s.execute(update(QueueJob).values(run_after=func.now()))
    drain(storage, llm)
    cand = client.get(f"/api/hr/candidates/{cid}", headers=hr).json()
    assert cand["score_status"] != "pending" and cand["waiting"] is None


def test_ai_quota_defers_without_using_attempts(client, hr, storage, llm, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "quota_global_ai_calls_per_day", 0)
    job_id = ready_job(client, hr)
    upload(client, hr, job_id, ("scan.pdf", make_scanned_pdf(), PDF))
    drain(storage, llm)
    assert queue_rows() == [("process_candidate", "queued", 0)]
    cand = client.get(f"/api/hr/jobs/{job_id}/candidates", headers=hr).json()[0]
    assert cand["waiting"]["reason"] == "quota" and cand["waiting"]["attempt"] == 0


def test_fresh_upload_is_not_waiting(client, hr):
    job_id = ready_job(client, hr)
    cand = upload(client, hr, job_id, ("a.pdf", make_pdf(), PDF)).json()["created"][0]
    assert cand["waiting"] is None


def test_stuck_job_is_reclaimed_after_lease(client, hr, storage, llm):
    job_id = ready_job(client, hr)
    upload(client, hr, job_id, ("a.pdf", make_pdf(), PDF))
    with get_sessionmaker()() as s, s.begin():
        s.execute(
            update(QueueJob).values(
                status="running", attempts=1, locked_at=func.now() - text("interval '6 minutes'")
            )
        )
    assert drain(storage, llm) == 1
    assert queue_rows() == [("process_candidate", "done", 2)]


def test_delete_candidate_and_job_remove_files(client, hr, storage, llm):
    job_id = ready_job(client, hr)
    created = upload(
        client,
        hr,
        job_id,
        ("a.pdf", make_pdf(), PDF),
        ("b.pdf", make_pdf([*CV_LINES, "b"]), PDF),
    ).json()["created"]
    drain(storage, llm)
    assert client.delete(f"/api/hr/candidates/{created[0]['id']}", headers=hr).status_code == 204
    assert client.get(f"/api/hr/candidates/{created[0]['id']}", headers=hr).status_code == 404
    drain(storage, llm)
    assert len(storage.objects) == 1
    assert client.delete(f"/api/hr/jobs/{job_id}", headers=hr).status_code == 204
    drain(storage, llm)
    assert storage.objects == {}
    with get_sessionmaker()() as s:
        for model in (CVDocument, Candidate, CVChunk):
            assert s.scalar(select(func.count()).select_from(model)) == 0


def test_other_workspaces_cannot_touch_candidates(client, hr, storage):
    job_id = ready_job(client, hr)
    cid = upload(client, hr, job_id, ("a.pdf", make_pdf(), PDF)).json()["created"][0]["id"]
    other = auth(make_token(account_type="hr"))
    assert client.get(f"/api/hr/candidates/{cid}", headers=other).status_code == 404
    assert client.delete(f"/api/hr/candidates/{cid}", headers=other).status_code == 404
    assert client.post(f"/api/hr/candidates/{cid}/retry", headers=other).status_code == 404
    assert client.get(f"/api/hr/jobs/{job_id}/candidates", headers=other).status_code == 404
    assert upload(client, other, job_id, ("b.pdf", make_pdf(), PDF)).status_code == 404
    candidate = auth(make_token(account_type="candidate"))
    assert client.get(f"/api/hr/candidates/{cid}", headers=candidate).status_code == 403


# ----------------------------------------------------------------------------- wake-up


def _wake(client, ts=None, sig=None):
    ts = ts or str(int(time.time()))
    sig = sig or worker.wake_signature(SECRET, ts)
    return client.post("/internal/worker", headers={"X-OT-Timestamp": ts, "X-OT-Signature": sig})


def test_worker_endpoint_requires_a_fresh_signature(client, hr):
    job_id = ready_job(client, hr)
    upload(client, hr, job_id, ("a.pdf", make_pdf(), PDF))
    assert client.post("/internal/worker").status_code == 401
    assert _wake(client, sig="0" * 64).status_code == 401
    old = str(int(time.time()) - 600)
    assert _wake(client, ts=old, sig=worker.wake_signature(SECRET, old)).status_code == 401
    assert (
        _wake(client, sig=worker.wake_signature("wrong-secret", str(int(time.time())))).status_code
        == 401
    )
    res = _wake(client)
    assert res.status_code == 200 and res.json() == {"processed": 1}


def test_worker_endpoint_hidden_when_not_configured(client, monkeypatch):
    from pydantic import SecretStr

    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "worker_secret", SecretStr(""))
    assert _wake(client).status_code == 404


def test_wake_hook_is_a_no_op_without_pg_net():
    # Settings configured, but this database has no pg_net: enqueueing must still work.
    with get_sessionmaker()() as s, s.begin():
        s.execute(
            text(
                "INSERT INTO ot_private.settings VALUES "
                "('worker_url', 'http://x'), ('worker_secret', 's')"
            )
        )
        s.execute(text("INSERT INTO jobs_queue (kind, payload) VALUES ('noop', '{}')"))
        s.execute(text("SELECT ot_private.wake_worker(true)"))
    with get_sessionmaker()() as s, s.begin():
        s.execute(text("DELETE FROM ot_private.settings"))
