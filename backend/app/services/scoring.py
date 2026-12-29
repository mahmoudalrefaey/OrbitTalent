"""HR scoring: runs the cascade for one candidate and stores the results.

Checkpoints commit after each expensive step, so a retry resumes with the embeddings already
saved, and LLM answers come from the AI cache instead of being paid for twice. An AI failure
raises (the job retries and the candidate is eventually marked failed): it is never turned
into a score or a rejection (audit BUG-01/02).
"""

import logging
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Candidate, CVChunk, CVDocument, Job, JobCriteria, JobRequirement, ScoreRun
from app.services import automation, pipeline, privacy, profile, quotas, usage
from app.services.ai.calls import Answer, cached_json, worker_quota
from app.services.ai.gemini import LLM
from app.services.cascade import hybrid, keywords
from app.services.cascade.llm_tiers import (
    DEEP_SYSTEM,
    PROMPT_VERSION,
    QUICK_SYSTEM,
    DeepEvaluation,
    JobContext,
    QuickScore,
    clamp,
    combine,
    deep_prompt,
    quick_prompt,
)
from app.services.queue import Permanent
from app.services.worker_deps import WorkerDeps

log = logging.getLogger(__name__)

_LEXICAL = text(
    """
    SELECT r.id, c.id, ts_rank_cd(c.tsv, q.query), c.tsv @@ q.query
      FROM job_requirements r
     CROSS JOIN LATERAL (SELECT plainto_tsquery('english', r.text) AS query) q
      JOIN cv_chunks c ON c.document_id = :doc
     WHERE r.job_id = :job
    """
)


def _now() -> datetime:
    return datetime.now(UTC)


def _fill_basics(c: Candidate, cv_text: str) -> None:
    """Location and experience read without AI, for CVs filtered before the AI step reads
    the profile. Only empty fields are filled: HR's corrections and earlier AI answers stay."""
    b = profile.basics(cv_text)
    if c.city is None and c.country is None:
        c.city, c.country = b.city, b.country
    if c.experience_years is None:
        c.experience_years = b.experience_years


def _reset(c: Candidate) -> None:
    c.tier_reached = 0
    c.job_match_pct = None
    c.overall_score = None
    c.ats_score = None
    c.ats_issues = []
    c.matched_keywords = []
    c.missing_keywords = []
    c.reasoning = ""
    c.coverage = []
    c.evaluation = None
    c.cache_hit = False
    c.est_cost_usd = 0.0


def _run(
    db: Session, c: Candidate, tier: int, outcome: str, score: float | None, **kw: Any
) -> None:
    db.add(
        ScoreRun(
            workspace_id=c.workspace_id,
            candidate_id=c.id,
            tier=tier,
            outcome=outcome,
            score=score,
            **kw,
        )
    )


def _llm_run(
    db: Session, c: Candidate, tier: int, score: float, ans: Answer, details: dict
) -> None:
    r = ans.result
    _run(
        db,
        c,
        tier,
        "scored",
        score,
        model=r.model,
        input_tokens=r.input_tokens,
        output_tokens=r.output_tokens,
        cached=ans.cached,
        cost_usd=ans.cost_usd,
        details=details,
    )
    c.cache_hit = c.cache_hit or ans.cached
    c.est_cost_usd = round((c.est_cost_usd or 0) + ans.cost_usd, 6)


def _finish(db: Session, c: Candidate, status: str) -> None:
    c.score_status = status
    c.scored_at = _now()
    c.pipeline_step = "scored"
    log.info(
        "candidate %s %s: tier=%s overall=%s cached=%s cost_usd=%.6f",
        c.id,
        status,
        c.tier_reached,
        c.overall_score,
        c.cache_hit,
        c.est_cost_usd or 0.0,
    )
    if status == "scored" and c.stage == "new":
        pipeline.change_stage(db, c, "ai_screened", reason="AI screening finished")
    # Rules run on every finished CV (scored or filtered). A broken rule must never fail
    # scoring, so anything unexpected is logged and skipped.
    try:
        automation.run(db, c, automation.rules_for(db, c.workspace_id, c.job_id))
    except Exception:
        log.exception("automation failed for candidate %s", c.id)


def job_context(job: Job, crit: JobCriteria) -> JobContext:
    return JobContext(
        title=job.title,
        jd_text=job.jd_text,
        required_skills=list(crit.required_skills),
        preferred_skills=list(crit.preferred_skills),
        must_haves=list(crit.must_haves),
        min_years=crit.min_years,
        min_degree=crit.min_degree,
        geo_allow=list(crit.geo_allow),
        geo_block=list(crit.geo_block),
    )


def lexical_rows(
    db: Session, job_id: int, doc_id: int, reqs: list[JobRequirement], chunks: list[CVChunk]
) -> list[hybrid.Lexical]:
    """Full-text rank per (requirement, chunk). A stemmed match counts as "stated" for plain
    words; short or symbol terms (C++, Go, .NET) must match exactly (with aliases)."""
    by_req = {r.id: r for r in reqs}
    by_chunk = {c.id: c for c in chunks}
    out = []
    for req_id, chunk_id, rank, fts in db.execute(_LEXICAL, {"doc": doc_id, "job": job_id}):
        term = by_req[req_id].text
        plain = len(term.strip()) > 3 and not any(ch in term for ch in "+#.")
        exact = keywords.mentions(by_chunk[chunk_id].text, term)
        out.append(hybrid.Lexical(req_id, chunk_id, float(rank), exact or (plain and bool(fts))))
    return out


def embed_chunks(
    llm: LLM, limits: list[quotas.Limit], redactor: privacy.Redactor, chunks: list[CVChunk]
) -> None:
    """Embed the chunks (all of one CV, in order) that aren't yet, without private details."""
    if all(c.embedding is not None for c in chunks):
        return
    safe = redactor.parts([c.text for c in chunks])
    todo = [
        (c, t or privacy.PRIVATE) for c, t in zip(chunks, safe, strict=True) if c.embedding is None
    ]
    with worker_quota(limits):
        out = llm.embed([t for _, t in todo], task="RETRIEVAL_DOCUMENT")
    for (c, _), v in zip(todo, out.vectors, strict=True):
        c.embedding, c.embedding_model = v, out.model


def ensure_embeddings(
    db: Session,
    llm: LLM,
    limits: list[quotas.Limit],
    reqs: list[JobRequirement],
    redactor: privacy.Redactor,
    chunks: list[CVChunk],
) -> None:
    todo_r = [r for r in reqs if r.embedding is None]
    if todo_r:
        with worker_quota(limits):
            out = llm.embed([r.text for r in todo_r], task="RETRIEVAL_QUERY")
        for r, v in zip(todo_r, out.vectors, strict=True):
            r.embedding, r.embedding_model = v, out.model
    embed_chunks(llm, limits, redactor, chunks)


def score_candidate(db: Session, cand: Candidate, deps: WorkerDeps) -> None:
    s = get_settings()
    job = db.get(Job, cand.job_id)
    crit = db.scalar(select(JobCriteria).where(JobCriteria.job_id == cand.job_id))
    doc = db.get(CVDocument, cand.document_id)
    if job is None or doc is None:
        return
    if crit is None:
        raise Permanent("This job has no criteria yet. Save them, then retry this CV.")
    cv_text = doc.text or ""
    limits = quotas.workspace_ai_limits(cand.workspace_id)
    owner = f"ws:{cand.workspace_id}"

    _reset(cand)
    cand.score_status = "processing"
    db.commit()  # visible progress

    # --- T0: keyword gate -------------------------------------------------------------
    gate = keywords.keyword_gate(
        cv_text, list(crit.required_skills), min_ratio=s.t0_min_required_ratio
    )
    cand.matched_keywords, cand.missing_keywords = gate.matched, gate.missing
    if not gate.passed:
        _run(
            db,
            cand,
            0,
            "filtered",
            round(gate.required_ratio * 100, 1),
            details={"matched": gate.matched, "missing": gate.missing},
        )
        cand.reasoning = (
            "Filtered at the keyword check: the CV doesn't mention enough of the required "
            f"skills. Missing: {', '.join(gate.missing)}."
        )
        _fill_basics(cand, cv_text)
        _finish(db, cand, "filtered_out")
        return
    _run(
        db,
        cand,
        0,
        "passed",
        round(gate.required_ratio * 100, 1),
        details={"matched": gate.matched, "missing": gate.missing},
    )

    # --- T1: hybrid similarity ---------------------------------------------------------
    reqs = list(
        db.scalars(
            select(JobRequirement)
            .where(JobRequirement.job_id == job.id)
            .order_by(JobRequirement.position)
        )
    )
    chunks = list(
        db.scalars(select(CVChunk).where(CVChunk.document_id == doc.id).order_by(CVChunk.position))
    )
    # The AI only ever sees the cleaned copy. Checks made here on the server use the CV itself.
    redactor = privacy.Redactor(cv_text, doc.filename)
    safe_text = redactor.text(cv_text)
    ensure_embeddings(db, deps.llm, limits, reqs, redactor, chunks)
    db.commit()  # checkpoint: embeddings are kept even if a later tier fails

    t1 = hybrid.match(
        [hybrid.Requirement(r.id, r.kind, r.text, r.weight, r.embedding) for r in reqs],
        [hybrid.ChunkIn(c.id, c.section, c.text, c.embedding) for c in chunks],
        lexical_rows(db, job.id, doc.id, reqs, chunks),
        weights=dict(crit.weights),
        sim_floor=s.t1_sim_floor,
        sim_full=s.t1_sim_full,
    )
    cand.tier_reached = 1
    cand.job_match_pct = t1.match_pct
    cand.coverage = [
        {
            "requirement": c.text,
            "kind": c.kind,
            "coverage": c.coverage,
            "evidence": c.evidence,
            "section": c.section,
            "stated": c.lexical,
        }
        for c in t1.coverage
    ]
    if reqs and t1.match_pct < s.t1_min_match_pct:
        _run(db, cand, 1, "filtered", t1.match_pct)
        weak = [c.text for c in t1.coverage if c.coverage < 0.5]
        cand.reasoning = (
            f"Filtered at requirement matching: {t1.match_pct:.0f}% of the job's requirements "
            f"are covered. Weak or missing: {', '.join(weak[:8])}."
        )
        _fill_basics(cand, cv_text)
        _finish(db, cand, "filtered_out")
        return
    _run(db, cand, 1, "passed", t1.match_pct)
    db.commit()

    # --- T2: quick LLM score -----------------------------------------------------------
    ctx = job_context(job, crit)
    quick_ans = cached_json(
        db,
        deps.llm,
        owner=owner,
        purpose="score_quick",
        version=PROMPT_VERSION,
        models=s.models_quick,
        system=QUICK_SYSTEM,
        prompt=quick_prompt(ctx, safe_text, t1.coverage),
        schema=QuickScore,
        limits=limits,
    )
    q = quick_ans.result.value
    if not quick_ans.cached:
        usage.record(
            db, purpose="score_quick", result=quick_ans.result, workspace_id=cand.workspace_id
        )
    quick_score = clamp(q.score)
    _llm_run(db, cand, 2, quick_score, quick_ans, {})
    cand.tier_reached = 2
    cand.ats_score = clamp(q.ats_score)
    cand.ats_issues = [i[:200] for i in privacy.real_issues(q.ats_issues)[:6]]
    cand.matched_keywords = sorted({*gate.matched, *q.matched_keywords[:30]}, key=str.casefold)
    cand.missing_keywords = [k for k in q.missing_keywords[:30] if k not in cand.matched_keywords]
    cand.experience_years = (
        q.experience_years if q.experience_years is None else clamp(q.experience_years, 0, 60)
    )
    cand.education = (q.education or None) and q.education[:200]
    cand.country = (q.country or None) and q.country[:80]
    cand.city = (q.city or None) and q.city[:80]
    cand.certifications = [x[:120] for x in q.certifications[:20]]
    cand.languages = [x[:60] for x in q.languages[:20]]
    cand.expected_salary = q.expected_salary if (q.expected_salary or 0) > 0 else None
    cand.reasoning = redactor.readable(q.reasoning)[:2000]
    cand.overall_score = combine(t1.match_pct, quick_score)
    db.commit()

    # --- T3: deep evaluation for strong candidates -------------------------------------
    if quick_score >= s.t3_min_quick_score:
        deep_ans = cached_json(
            db,
            deps.llm,
            owner=owner,
            purpose="score_deep",
            version=PROMPT_VERSION,
            models=s.models_deep,
            system=DEEP_SYSTEM,
            prompt=deep_prompt(ctx, safe_text, t1.coverage),
            schema=DeepEvaluation,
            limits=limits,
        )
        d = deep_ans.result.value
        if not deep_ans.cached:
            usage.record(
                db, purpose="score_deep", result=deep_ans.result, workspace_id=cand.workspace_id
            )
        deep_score = clamp(d.score)
        _llm_run(db, cand, 3, deep_score, deep_ans, {})
        cand.tier_reached = 3
        cand.evaluation = redactor.readable({**d.model_dump(), "model": deep_ans.result.model})
        cand.reasoning = redactor.readable(d.reasoning)[:3000]
        cand.overall_score = combine(t1.match_pct, deep_score)

    _finish(db, cand, "scored")
