"""Candidate CV coach: queue handlers for parsing a job seeker's CV, assessing it against a
pasted job description, and proposing text-only tailoring edits.

Uses the same engine as HR scoring (criteria extraction, T0 keyword gate, T1 hybrid
coverage, T2 quick score), then a coaching review instead of a hiring verdict. Nothing here
touches an HR workspace: every row is owned by one user_id.
"""

import logging
from dataclasses import replace
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field
from sqlalchemy import bindparam, select, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Session
from sqlalchemy.types import Text

from app.core.config import get_settings
from app.models import Assessment, CVChunk, CVDocument, CVWording, Profile, ProfileFill, TailoredCV
from app.schemas.cv_maker import Content, Made, Worded
from app.schemas.jobs import DEFAULT_WEIGHTS
from app.services import candidate_profile, criteria, cv_maker, privacy, quotas, usage
from app.services.ai.calls import cached_json, worker_quota
from app.services.cascade import hybrid, keywords
from app.services.cascade.llm_tiers import (
    CV_CHARS,
    JD_CHARS,
    PROMPT_VERSION,
    QUICK_SYSTEM,
    UNTRUSTED,
    JobContext,
    QuickScore,
    Verdict,
    clamp,
    combine,
    coverage_block,
    criteria_block,
    quick_prompt,
)
from app.services.cv_maker import wording
from app.services.documents import parse_document
from app.services.queue import Permanent
from app.services.scoring import embed_chunks
from app.services.storage import StorageNotFound
from app.services.tailoring import guardrail, spans
from app.services.tailoring import llm as tailor_llm
from app.services.worker_deps import WorkerDeps

log = logging.getLogger(__name__)

PARSE = "coach_parse"
ASSESS = "coach_assess"
TAILOR = "coach_tailor"
FILL = "coach_profile"
IMPROVE = "coach_wording"


def doc_key(document_id: int) -> str:
    return f"coach-doc:{document_id}"


def assessment_key(assessment_id: int) -> str:
    return f"assessment:{assessment_id}"


def fill_key(user_id: UUID, document_id: int) -> str:
    return f"profile-fill:{user_id}:{document_id}"


def wording_key(user_id: UUID) -> str:
    return f"cv-wording:{user_id}"


def tailored_key(tailored_id: int) -> str:
    return f"tailored:{tailored_id}"


GENERIC_FAILURE = "We couldn't finish this after several tries. Please try again."
KIND_WEIGHT = criteria.KIND_WEIGHT

# ============================================================================ review

COACH_SYSTEM = (
    "You are a supportive, honest career coach. A job seeker wants to know how well their "
    "CV fits one job and how to improve it. Judge only what the CV shows; never assume "
    "skills it doesn't show. For every requirement decide whether the CV shows it (yes / "
    "partial / no) with short evidence. Recommendations must be concrete and actionable "
    "(what to change in the CV and where), most impactful first, and must never suggest "
    "claiming experience, skills, employers, dates or numbers the person doesn't have: for a "
    "real gap, suggest how to learn it or how to present related experience truthfully. "
    "Ignore protected traits (name, gender, age, nationality, photo, marital status). "
    + privacy.HIDDEN_NOTE
    + UNTRUSTED
)


class Gap(BaseModel):
    requirement: str
    severity: Literal["missing", "weak"]
    advice: str = Field(description="One or two sentences: what to do about it, truthfully.")


class Recommendation(BaseModel):
    priority: Literal["high", "medium", "low"]
    title: str = Field(description="Short imperative, e.g. 'Lead your summary with Python'.")
    detail: str = Field(description="What to change and where in the CV.")
    requirement: str = Field(description="The job requirement it helps with, or empty.")


class CoachReview(BaseModel):
    score: int = Field(description="Overall fit for the job, 0-100.")
    summary: str = Field(description="2-3 sentences: how well the CV fits and why.")
    verdicts: list[Verdict]
    strengths: list[str] = Field(description="Up to 6 things the CV shows well for this job.")
    gaps: list[Gap] = Field(description="Requirements the CV misses or shows weakly.")
    recommendations: list[Recommendation] = Field(description="Up to 8, most impactful first.")


def review_prompt(job: JobContext, cv_text: str, coverage: list[hybrid.Coverage]) -> str:
    return (
        f"{criteria_block(job)}\n\n"
        f"<job_description>\n{job.jd_text[:JD_CHARS]}\n</job_description>\n\n"
        f"{coverage_block(coverage)}\n\n<cv>\n{cv_text[:CV_CHARS]}\n</cv>\n\n"
        "Review this CV for the job and coach the job seeker."
    )


# ============================================================================ helpers


def _now() -> datetime:
    return datetime.now(UTC)


def owner_key(user_id: UUID) -> str:
    return f"user:{user_id}"


def job_context(a: Assessment) -> JobContext:
    c = a.criteria or {}
    return JobContext(
        title=a.job_title,
        jd_text=a.jd_text,
        required_skills=list(c.get("required_skills", [])),
        preferred_skills=list(c.get("preferred_skills", [])),
        must_haves=list(c.get("must_haves", [])),
        min_years=int(c.get("min_years", 0) or 0),
        min_degree=c.get("min_degree"),
        geo_allow=list(c.get("geo_allow", [])),
        geo_block=list(c.get("geo_block", [])),
    )


def job_terms(a: Assessment) -> list[str]:
    c = a.criteria or {}
    return [*c.get("required_skills", []), *c.get("preferred_skills", [])]


def job_text(a: Assessment) -> str:
    """Everything the job says, for telling its ordinary words from names."""
    reqs = " ".join(str(r.get("text", "")) for r in (a.requirements or []))
    return f"{a.job_title}\n{a.jd_text}\n{reqs}"


def requirements_from(crit: dict[str, Any]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for kind, key in (
        ("required_skill", "required_skills"),
        ("must_have", "must_haves"),
        ("preferred_skill", "preferred_skills"),
    ):
        for t in crit.get(key, []):
            out.append({"id": len(out) + 1, "kind": kind, "text": t, "weight": KIND_WEIGHT[kind]})
    return out


_LEXICAL = text(
    """
    SELECT r.idx, c.id, ts_rank_cd(c.tsv, q.query), c.tsv @@ q.query
      FROM unnest(:texts) WITH ORDINALITY AS r(text, idx)
     CROSS JOIN LATERAL (SELECT plainto_tsquery('english', r.text) AS query) q
      JOIN cv_chunks c ON c.document_id = :doc
    """
).bindparams(bindparam("texts", type_=ARRAY(Text)))


def _lexical(
    db: Session, doc_id: int, reqs: list[dict[str, Any]], chunks: list[CVChunk]
) -> list[hybrid.Lexical]:
    by_chunk = {c.id: c for c in chunks}
    out = []
    rows = db.execute(_LEXICAL, {"texts": [r["text"] for r in reqs], "doc": doc_id})
    for idx, chunk_id, rank, fts in rows:
        term = reqs[idx - 1]["text"]
        plain = len(term.strip()) > 3 and not any(ch in term for ch in "+#.")
        exact = keywords.mentions(by_chunk[chunk_id].text, term)
        out.append(
            hybrid.Lexical(reqs[idx - 1]["id"], chunk_id, float(rank), exact or (plain and fts))
        )
    return out


def _redactor(db: Session, doc: CVDocument) -> privacy.Redactor:
    """For a job seeker's own CV: their website may stay if they agreed."""
    return privacy.Redactor(doc.text or "", doc.filename, websites=websites_agreed(db, doc.user_id))


def websites_agreed(db: Session, user_id: UUID | None) -> bool:
    asked = select(Profile.websites_agreed_at).where(Profile.user_id == user_id)
    return db.scalar(asked) is not None


def _ensure_parsed(db: Session, doc: CVDocument, deps: WorkerDeps) -> None:
    if doc.parse_status == "parsed":
        return
    assert doc.user_id is not None
    parse_document(db, doc, storage=deps.storage)
    db.commit()  # checkpoint: a retry won't parse again


# ============================================================================ handlers


def parse_cv(db: Session, payload: dict[str, Any], deps: WorkerDeps) -> None:
    doc = db.scalar(
        select(CVDocument).where(CVDocument.id == payload["document_id"]).with_for_update()
    )
    if doc is None or doc.user_id is None:
        return
    _ensure_parsed(db, doc, deps)


def fail_parse(db: Session, payload: dict[str, Any], message: str) -> None:
    doc = db.get(CVDocument, payload.get("document_id"))
    if doc is not None and doc.parse_status != "parsed":
        doc.parse_status = "failed"
        doc.parse_error = message


def assess(db: Session, payload: dict[str, Any], deps: WorkerDeps) -> None:
    s = get_settings()
    a = db.scalar(
        select(Assessment).where(Assessment.id == payload["assessment_id"]).with_for_update()
    )
    if a is None:
        return
    doc = db.get(CVDocument, a.cv_document_id)
    if doc is None or doc.user_id != a.user_id:
        return
    uid = str(a.user_id)
    limits = quotas.user_ai_limits(uid)
    a.status, a.error = "processing", ""
    db.commit()

    _ensure_parsed(db, doc, deps)
    a = db.get(Assessment, payload["assessment_id"])
    if a is None:
        return

    # --- criteria from the pasted job description (kept across retries) ------------------
    if a.criteria is None:
        with worker_quota(limits):
            crit, result = criteria.extract(deps.llm, a.job_title, a.jd_text)
        usage.record(db, purpose="coach_extract", result=result, user_id=a.user_id)
        a.criteria = crit.model_dump()
        a.requirements = requirements_from(a.criteria)
        db.commit()
    reqs = [dict(r) for r in a.requirements]
    if not reqs:
        raise Permanent(
            "We couldn't find any requirements in this job description. Paste the full "
            "description, including the skills and experience it asks for."
        )

    # --- embeddings (checkpointed) --------------------------------------------------------
    chunks = list(
        db.scalars(select(CVChunk).where(CVChunk.document_id == doc.id).order_by(CVChunk.position))
    )
    todo_r = [r for r in reqs if not r.get("embedding")]
    if todo_r:
        with worker_quota(limits):
            out = deps.llm.embed([r["text"] for r in todo_r], task="RETRIEVAL_QUERY")
        for r, v in zip(todo_r, out.vectors, strict=True):
            r["embedding"] = [float(x) for x in v]
        a.requirements = reqs
    # The AI only ever sees the cleaned copy. Checks made here on the server use the CV itself.
    cv_text = doc.text or ""
    redactor = _redactor(db, doc)
    safe_text = redactor.text(cv_text)
    embed_chunks(deps.llm, limits, redactor, chunks)
    db.commit()

    ctx = job_context(a)

    # --- T0 + T1: measured, no AI ---------------------------------------------------------
    gate = keywords.keyword_gate(cv_text, ctx.required_skills, min_ratio=s.t0_min_required_ratio)
    t1 = hybrid.match(
        [
            hybrid.Requirement(r["id"], r["kind"], r["text"], r["weight"], r["embedding"])
            for r in reqs
        ],
        [hybrid.ChunkIn(c.id, c.section, c.text, c.embedding) for c in chunks],
        _lexical(db, doc.id, reqs, chunks),
        weights=dict((a.criteria or {}).get("weights") or DEFAULT_WEIGHTS),
        sim_floor=s.t1_sim_floor,
        sim_full=s.t1_sim_full,
    )
    a.match_pct = t1.match_pct
    a.coverage = [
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

    # --- T2 quick score (ATS readability and keywords) ------------------------------------
    owner = owner_key(a.user_id)
    quick = cached_json(
        db,
        deps.llm,
        owner=owner,
        purpose="coach_quick",
        version=PROMPT_VERSION,
        models=s.models_quick,
        system=QUICK_SYSTEM,
        prompt=quick_prompt(ctx, safe_text, t1.coverage),
        schema=QuickScore,
        limits=limits,
    )
    if not quick.cached:
        usage.record(db, purpose="coach_quick", result=quick.result, user_id=a.user_id)
    q = quick.result.value
    matched = sorted({*gate.matched, *q.matched_keywords[:30]}, key=str.casefold)
    a.keywords = {
        "matched": matched,
        "missing": [k for k in q.missing_keywords[:30] if k not in matched],
        "required_missing": gate.missing,
    }
    a.quick = {
        "score": clamp(q.score),
        "ats_score": clamp(q.ats_score),
        "ats_issues": [i[:200] for i in privacy.real_issues(q.ats_issues)[:6]],
        "model": quick.result.model,
    }
    db.commit()

    # --- coaching review ------------------------------------------------------------------
    rev = cached_json(
        db,
        deps.llm,
        owner=owner,
        purpose="coach_review",
        version=PROMPT_VERSION,
        models=s.models_deep,
        system=COACH_SYSTEM,
        prompt=review_prompt(ctx, safe_text, t1.coverage),
        schema=CoachReview,
        limits=limits,
    )
    if not rev.cached:
        usage.record(db, purpose="coach_review", result=rev.result, user_id=a.user_id)
    r = rev.result.value
    review = {
        "score": clamp(r.score),
        "summary": r.summary[:2000],
        "verdicts": [v.model_dump() for v in r.verdicts[:40]],
        "strengths": [x[:300] for x in r.strengths[:6]],
        "gaps": [g.model_dump() for g in r.gaps[:20]],
        "recommendations": [x.model_dump() for x in r.recommendations[:8]],
        "model": rev.result.model,
    }
    a.review = redactor.readable(review)
    a.fit_score = combine(t1.match_pct, clamp(r.score))
    a.status = "done"
    a.completed_at = _now()


def fail_assessment(db: Session, payload: dict[str, Any], message: str) -> None:
    a = db.get(Assessment, payload.get("assessment_id"))
    if a is not None:
        a.status, a.error = "failed", message
        doc = db.get(CVDocument, a.cv_document_id)
        if doc is not None and doc.parse_status not in ("parsed", "failed"):
            doc.parse_status, doc.parse_error = "failed", message


# ---------------------------------------------------------------------------- profile


def _fill(db: Session, payload: dict[str, Any]) -> ProfileFill | None:
    """The request this job is for, unless it was discarded or replaced since."""
    f = db.scalar(
        select(ProfileFill)
        .where(ProfileFill.user_id == UUID(payload["user_id"]))
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    return f if f is not None and f.document_id == payload["document_id"] else None


def fill_profile(db: Session, payload: dict[str, Any], deps: WorkerDeps) -> None:
    """Suggest profile details from a CV. The person checks them before anything is saved."""
    s = get_settings()
    f = _fill(db, payload)
    doc = db.get(CVDocument, payload["document_id"])
    if f is None or f.status == "ready" or doc is None or doc.user_id != f.user_id:
        return
    user_id = f.user_id
    f.status, f.error = "processing", ""
    db.commit()

    _ensure_parsed(db, doc, deps)
    redactor = _redactor(db, doc)
    answer = cached_json(
        db,
        deps.llm,
        owner=owner_key(user_id),
        purpose="coach_profile",
        version=candidate_profile.FILL_VERSION,
        models=s.models_quick,
        system=candidate_profile.FILL_SYSTEM,
        prompt=candidate_profile.fill_prompt(redactor.text(doc.text or "")[:CV_CHARS]),
        schema=candidate_profile.Draft,
        limits=quotas.user_ai_limits(str(user_id)),
    )
    if not answer.cached:
        usage.record(db, purpose="coach_profile", result=answer.result, user_id=user_id)
    f = _fill(db, payload)
    if f is None:
        return
    cv_text = redactor.ordered(doc.text or "")
    f.suggested = candidate_profile.suggest(answer.result.value, cv_text).model_dump()
    f.status = "ready"


def fail_fill(db: Session, payload: dict[str, Any], message: str) -> None:
    f = _fill(db, payload)
    if f is not None:
        f.status, f.error = "failed", message
        doc = db.get(CVDocument, f.document_id)
        if doc is not None and doc.parse_status == "pending":
            doc.parse_status, doc.parse_error = "failed", message


# ---------------------------------------------------------------------------- CV wording


def safe_pieces(db: Session, user_id: UUID) -> tuple[list[wording.Piece], dict[str, wording.Piece]]:
    """The parts of the profile to reword, and those of them the AI may see. A part with private
    details in it never goes, because its new version would lose them."""
    account = db.get(Profile, user_id)
    name = f"Name: {account.name}" if account and account.name else ""
    redactor = privacy.Redactor(name, websites=websites_agreed(db, user_id))
    found = wording.pieces(candidate_profile.read(db, user_id))
    safe = {
        p.id: replace(p, about=redactor.fragment(p.about))
        for p in found
        if redactor.fragment(redactor.typed(p.text)) == p.text
    }
    return found, safe


def saved_words(row: CVWording | None) -> dict[str, Worded]:
    return {k: Worded.model_validate(v) for k, v in row.parts.items()} if row else {}


def to_improve(safe: dict[str, wording.Piece], saved: dict[str, Worded]) -> list[wording.Piece]:
    """New parts, and parts the person has changed since."""
    return [p for p in safe.values() if p.id not in saved or saved[p.id].original != p.text]


def _wording(db: Session, payload: dict[str, Any]) -> CVWording | None:
    return db.scalar(
        select(CVWording)
        .where(CVWording.user_id == UUID(payload["user_id"]))
        .with_for_update()
        .execution_options(populate_existing=True)
    )


def improve_wording(db: Session, payload: dict[str, Any], deps: WorkerDeps) -> None:
    """Reword what someone wrote in their profile. They review it; the profile never changes."""
    s = get_settings()
    row = _wording(db, payload)
    if row is None or row.status == "ready":
        return
    user_id = row.user_id
    row.status, row.error = "processing", ""
    todo = to_improve(safe_pieces(db, user_id)[1], saved_words(row))
    db.commit()

    def ask(system: str, prompt: str, schema: type[BaseModel]) -> BaseModel:
        answer = cached_json(
            db,
            deps.llm,
            owner=owner_key(user_id),
            purpose=IMPROVE,
            version=wording.PROMPT_VERSION,
            models=s.models_quick,
            system=system,
            prompt=prompt,
            schema=schema,
            limits=quotas.user_ai_limits(str(user_id)),
        )
        if not answer.cached:
            usage.record(db, purpose=IMPROVE, result=answer.result, user_id=user_id)
        db.commit()  # a retry goes on from here
        return answer.result.value

    said = {p.id: p.text for p in todo}
    new = {
        r.id: Worded(original=said[r.id], improved=r.text, question=r.question).model_dump()
        for r in wording.reword(ask, todo)
    }
    row = _wording(db, payload)
    if row is None:  # the profile was cleared meanwhile
        return
    row.parts = {**row.parts, **new}
    row.status = "ready"


def fail_wording(db: Session, payload: dict[str, Any], message: str) -> None:
    row = _wording(db, payload)
    if row is not None and row.status != "ready":
        row.status, row.error = "failed", message
        quotas.refund([quotas.cv_wording_limit(payload["user_id"])])


# ---------------------------------------------------------------------------- tailoring


def load_file(deps_storage, doc: CVDocument) -> bytes:
    try:
        return deps_storage.get(doc.storage_path)
    except StorageNotFound as exc:
        raise Permanent("Your CV file is missing. Please upload it again.") from exc


def content_of(doc: CVDocument) -> Content | None:
    """Every word of a CV made here. Tailoring changes these and makes the CV again; other CVs
    are changed inside the file the person uploaded."""
    return Made.model_validate(doc.made).content if doc.made else None


def units_of(data: bytes, doc: CVDocument) -> list[spans.Unit]:
    content = content_of(doc)
    return cv_maker.units(content) if content else spans.units_for(data, doc.kind)


def check_edit(
    data: bytes,
    doc: CVDocument,
    unit: spans.Unit,
    new_text: str,
    *,
    terms: list[str],
    ai: bool,
    job: str = "",
    facts: str = "",
) -> tuple[str, list[str], dict[str, float] | None]:
    """Status, problems and PDF fit for one edit. AI edits that break the guardrail are
    blocked; a person's own wording only gets warnings (it's their CV), but must still fit.
    `facts` are the confirmed profile facts this edit says it uses."""
    found = guardrail.problems(
        unit.text,
        new_text,
        max_chars=unit.max_chars,
        job_terms=terms,
        cv_text=doc.text or unit.text,
        job_text=job,
        facts=facts,
    )
    too_long = [p for p in found if p.startswith("Too long")]
    if ai and found:
        return "blocked", found, None
    if too_long:
        return "blocked", too_long, None
    if doc.kind == "pdf" and not doc.made:
        fit = spans.check_pdf_fit(data, unit, new_text)
        if not fit.ok:
            return "blocked", [f"Can't apply without changing the layout: {fit.reason}."], None
        return "proposed", found, {"lineheight": fit.lineheight, "dy": fit.dy}
    return "proposed", found, None


def safe_units(redactor: privacy.Redactor, units: list[spans.Unit]) -> list[dict[str, Any]]:
    """The parts of the CV file to show the AI. A part with private details is cleaned and
    can't be rewritten, because the AI's version would lose what was hidden."""
    listed = [u for u in units if u.text]
    out = []
    for u, safe in zip(listed, redactor.parts([u.text for u in listed]), strict=True):
        if safe:
            out.append({**u.public(), "text": safe, "editable": u.editable and safe == u.text})
    return out


def tailor(db: Session, payload: dict[str, Any], deps: WorkerDeps) -> None:
    s = get_settings()
    t = db.scalar(
        select(TailoredCV).where(TailoredCV.id == payload["tailored_id"]).with_for_update()
    )
    if t is None:
        return
    a = db.get(Assessment, t.assessment_id)
    doc = db.get(CVDocument, t.source_document_id)
    if a is None or doc is None or a.status != "done":
        return
    t.status, t.error = "processing", ""
    db.commit()

    data = load_file(deps.storage, doc)
    units = units_of(data, doc)
    by_id = {u.id: u for u in units}
    review = a.review or {}
    redactor = _redactor(db, doc)
    gaps = [f"{g['requirement']} ({g['severity']})" for g in review.get("gaps", [])]
    recs = [redactor.fragment(x["title"]) for x in review.get("recommendations", [])]
    listed = safe_units(redactor, units)[:150]
    editable = {u["id"] for u in listed if u["editable"]}
    facts = {f.id: f for f in candidate_profile.facts_for_ai(db, t.user_id, redactor)}
    plan = cached_json(
        db,
        deps.llm,
        owner=owner_key(t.user_id),
        purpose="coach_tailor",
        version=tailor_llm.PROMPT_VERSION,
        models=s.models_deep,
        system=tailor_llm.SYSTEM,
        prompt=tailor_llm.prompt(
            a.job_title, a.jd_text, gaps, recs, listed, [(f.id, f.safe) for f in facts.values()]
        ),
        schema=tailor_llm.TailorPlan,
        limits=quotas.user_ai_limits(str(t.user_id)),
    )
    if not plan.cached:
        usage.record(db, purpose="coach_tailor", result=plan.result, user_id=t.user_id)

    terms = job_terms(a)
    edits: list[dict[str, Any]] = []
    seen: set[str] = set()
    for e in plan.result.value.edits:
        unit = by_id.get(e.span_id)
        if unit is None or unit.id not in editable or unit.id in seen:
            continue
        new = spans.norm(e.new_text)
        if not new or new == unit.text or privacy.LABEL.search(new):
            continue
        seen.add(unit.id)
        used = [facts[i] for i in dict.fromkeys(e.facts) if i in facts]
        known = "\n".join(f.text for f in used)
        status, found, fit = check_edit(
            data, doc, unit, new, terms=terms, ai=True, job=job_text(a), facts=known
        )
        edits.append(
            {
                "id": f"e{len(edits) + 1}",
                "span_id": unit.id,
                "page": unit.page,
                "original": unit.text,
                "proposed": new,
                "text": new,
                "reason": e.reason[:400],
                "requirement": e.requirement[:200],
                "status": status,
                "problems": found,
                "custom": False,
                "fit": fit,
                "from_profile": [f.label for f in used],
                "facts": known,
            }
        )
        if len(edits) >= tailor_llm.MAX_EDITS:
            break
    t.edits = edits
    t.model = plan.result.model
    t.status = "ready"


def fail_tailor(db: Session, payload: dict[str, Any], message: str) -> None:
    t = db.get(TailoredCV, payload.get("tailored_id"))
    if t is not None:
        t.status, t.error = "failed", message


# ---------------------------------------------------------------------------- output


def same_unit(unit: spans.Unit | None, edit: dict[str, Any]) -> bool:
    """Whether `unit` is still the text this edit was made for."""
    return unit is not None and unit.text == spans.norm(edit.get("original", ""))


def accepted(t: TailoredCV) -> list[dict[str, Any]]:
    return [e for e in t.edits if e["status"] == "accepted"]


def tailored_made(doc: CVDocument, edits: list[dict[str, Any]]) -> Made | None:
    """What a tailored copy of a CV made here says."""
    if not doc.made:
        return None
    made = Made.model_validate(doc.made)
    units = {u.id: u for u in cv_maker.units(made.content)}
    new = {e["span_id"]: e["text"] for e in edits if same_unit(units.get(e["span_id"]), e)}
    return Made(choices=made.choices, content=cv_maker.with_edits(made.content, new))


def build_tailored(data: bytes, doc: CVDocument, edits: list[dict[str, Any]]) -> bytes:
    """The candidate's own file with the accepted edits applied (same format as the source)."""
    units = {u.id: u for u in units_of(data, doc)}
    # Apply an edit only where its text still is: never to another part of the CV.
    edits = [e for e in edits if same_unit(units.get(e["span_id"]), e)]
    if not edits:
        return data
    if doc.made:
        made = tailored_made(doc, edits)
        assert made is not None
        return cv_maker.make(made.choices.design, made.choices.colour, made.content).pdf
    if doc.kind == "pdf":
        return spans.apply_pdf(
            data,
            units,
            {
                e["span_id"]: (e["text"], e["fit"]["lineheight"], e["fit"]["dy"])
                for e in edits
                if e.get("fit")
            },
        )
    return spans.apply_docx(data, {e["span_id"]: e["text"] for e in edits})
