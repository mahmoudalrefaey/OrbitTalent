"""HR candidate search: hybrid (embeddings + full text, fused with RRF) plus filters.

Only rows owned by the caller's workspace are ever read (every query filters on
workspace_id), so a candidate-coach CV, which has no workspace, can never appear.
"""

import json
import logging
import re
from dataclasses import dataclass

from fastapi import HTTPException, status
from sqlalchemy import ColumnElement, and_, exists, func, or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import AICache, Candidate, CVChunk, CVDocument
from app.schemas.insights import SearchRequest
from app.services import privacy, quotas
from app.services.ai.calls import cache_key
from app.services.ai.gemini import LLM, AIUnavailable
from app.services.parsing import excerpt

log = logging.getLogger(__name__)

RRF_K = 60
CANDIDATE_POOL = 400


@dataclass(frozen=True)
class Hit:
    candidate_id: int
    relevance: float
    snippet: str | None


def _ci_in_array(column, value: str) -> ColumnElement[bool]:
    k = func.unnest(column).table_valued("k").alias("k")
    return exists(select(1).select_from(k).where(func.lower(k.c.k) == value.casefold()))


def filters(ws: int, req: SearchRequest) -> list[ColumnElement[bool]]:
    where: list[ColumnElement[bool]] = [Candidate.workspace_id == ws]
    if req.job_id is not None:
        where.append(Candidate.job_id == req.job_id)
    if req.stage:
        where.append(Candidate.stage == req.stage)
    if req.country:
        where.append(func.lower(Candidate.country) == req.country.casefold())
    if req.city:
        where.append(func.lower(Candidate.city) == req.city.casefold())
    if req.min_experience is not None:
        where.append(Candidate.experience_years >= req.min_experience)
    if req.max_experience is not None:
        where.append(Candidate.experience_years <= req.max_experience)
    if req.education:
        pattern = req.education.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        where.append(Candidate.education.ilike(f"%{pattern}%", escape="\\"))
    if req.min_score is not None:
        where.append(Candidate.overall_score >= req.min_score)
    if req.max_score is not None:
        where.append(Candidate.overall_score <= req.max_score)
    if req.applied_after:
        where.append(Candidate.created_at >= req.applied_after)
    if req.applied_before:
        where.append(Candidate.created_at <= req.applied_before)
    if req.max_salary is not None:
        where.append(Candidate.expected_salary <= req.max_salary)
    for skill in req.skills:
        skill = skill.strip()[:80]
        if not skill:
            continue
        stated = exists(
            select(1).where(
                CVChunk.document_id == Candidate.document_id,
                CVChunk.tsv.op("@@")(func.plainto_tsquery("english", skill)),
            )
        )
        where.append(or_(_ci_in_array(Candidate.matched_keywords, skill), stated))
    if req.languages:
        where.append(
            or_(*[_ci_in_array(Candidate.languages, lang.strip()[:60]) for lang in req.languages])
        )
    return where


_NAME_LOOKUP_WORDS = 12
_NAME_LOOKUP_CVS = 20


def _without_private_details(db: Session, ws: int, q: str) -> str:
    """The query as the AI may see it: without contact details and without the names of the
    people in this workspace. The keyword search still uses every word."""
    q = privacy.LABEL.sub(" ", privacy.Redactor("").fragment(q))
    for word in list(dict.fromkeys(re.findall(r"[^\W\d_]{3,}", q)))[:_NAME_LOOKUP_WORDS]:
        if not privacy.could_be_a_name(word):
            continue
        cvs = db.execute(
            select(CVDocument.text, CVDocument.filename)
            .where(
                CVDocument.workspace_id == ws,
                exists(
                    select(1).where(
                        CVChunk.document_id == CVDocument.id,
                        CVChunk.position <= 1,
                        CVChunk.tsv.op("@@")(func.plainto_tsquery("english", word)),
                    )
                ),
            )
            .limit(_NAME_LOOKUP_CVS)
        )
        if any(privacy.is_in_name(word, text or "", filename) for text, filename in cvs):
            q = re.sub(rf"(?<!\w){re.escape(word)}(?:['’]s)?(?!\w)", " ", q)
    return re.sub(r"\s+", " ", q).strip(" ,.-")


def _query_vector(db: Session, llm: LLM, ws: int, user_id: str, q: str) -> list[float] | None:
    """Embed the query (cached). None when AI is unavailable or the allowance is used up, or
    when the query is only a person's name or contact details."""
    q = _without_private_details(db, ws, q)
    if not any(ch.isalnum() for ch in q):
        return None
    s = get_settings()
    key = cache_key(f"ws:{ws}", "embed_query", [s.embedding_model], "1", q.casefold())
    hit = db.get(AICache, key)
    if hit is not None:
        return list(hit.value["v"])
    limits = quotas.hr_ai_limits(
        ws, user_id, per_minute_metric="search", per_minute_limit=s.rate_search_per_minute
    )
    try:
        with quotas.reserved(limits):
            out = llm.embed([q], task="RETRIEVAL_QUERY")
    except AIUnavailable as exc:
        log.info("search falling back to keywords: %s", exc)
        return None
    except HTTPException as exc:  # allowance used up: still answer, with keywords only
        if exc.status_code == status.HTTP_429_TOO_MANY_REQUESTS:
            return None
        raise
    vec = out.vectors[0]
    db.execute(
        insert(AICache)
        .values(
            key=key,
            owner=f"ws:{ws}",
            purpose="embed_query",
            model=out.model,
            value=json.loads(json.dumps({"v": vec})),
            input_tokens=0,
            output_tokens=0,
        )
        .on_conflict_do_nothing(index_elements=["key"])
    )
    return vec


def hybrid_hits(db: Session, llm: LLM, ws: int, user_id: str, q: str) -> tuple[list[Hit], bool]:
    """Rank the workspace's candidates for a free-text query. Returns (hits, used_vectors)."""
    s = get_settings()
    best_snippet: dict[int, str] = {}
    lex_rank: dict[int, int] = {}
    tsq = func.websearch_to_tsquery("english", q)
    lex_rows = db.execute(
        select(CVChunk.document_id, func.max(func.ts_rank_cd(CVChunk.tsv, tsq)).label("r"))
        .where(CVChunk.workspace_id == ws, CVChunk.tsv.op("@@")(tsq))
        .group_by(CVChunk.document_id)
        .order_by(text("r DESC"))
        .limit(CANDIDATE_POOL)
    ).all()
    for i, (doc_id, _r) in enumerate(lex_rows):
        lex_rank[doc_id] = i + 1

    vec_rank: dict[int, int] = {}
    vec = _query_vector(db, llm, ws, user_id, q)
    if vec is not None:
        # pgvector 0.8: keep scanning the HNSW index until enough rows pass the filter.
        db.execute(text("SET LOCAL hnsw.iterative_scan = relaxed_order"))
        max_distance = 1 - s.t1_sim_floor  # same calibration as scoring
        dist = CVChunk.embedding.cosine_distance(vec)
        rows = db.execute(
            select(CVChunk.document_id, CVChunk.text, dist.label("d"))
            .where(CVChunk.workspace_id == ws, CVChunk.embedding.is_not(None))
            .order_by(dist)
            .limit(CANDIDATE_POOL)
        ).all()
        for doc_id, chunk_text, d in rows:
            if d > max_distance or doc_id in vec_rank:
                continue
            vec_rank[doc_id] = len(vec_rank) + 1
            best_snippet.setdefault(doc_id, excerpt(chunk_text, 280))

    docs = set(lex_rank) | set(vec_rank)
    if not docs:
        return [], vec is not None
    if lex_rank:
        # A snippet for keyword-only hits: their best full-text chunk.
        for doc_id, chunk_text in db.execute(
            select(CVChunk.document_id, CVChunk.text)
            .where(
                CVChunk.workspace_id == ws,
                CVChunk.document_id.in_(list(lex_rank)),
                CVChunk.tsv.op("@@")(tsq),
            )
            .order_by(CVChunk.document_id, func.ts_rank_cd(CVChunk.tsv, tsq).desc())
        ):
            best_snippet.setdefault(doc_id, excerpt(chunk_text, 280))
    by_doc = dict(
        db.execute(
            select(Candidate.document_id, Candidate.id).where(
                Candidate.workspace_id == ws, Candidate.document_id.in_(list(docs))
            )
        ).all()
    )
    hits = []
    for doc_id in docs:
        if doc_id not in by_doc:
            continue
        score = sum(1 / (RRF_K + r[doc_id]) for r in (lex_rank, vec_rank) if doc_id in r)
        hits.append(Hit(by_doc[doc_id], round(score, 6), best_snippet.get(doc_id)))
    hits.sort(key=lambda h: h.relevance, reverse=True)
    return hits, vec is not None


def search(db: Session, llm: LLM, ws: int, user_id: str, req: SearchRequest):
    where = filters(ws, req)
    q = (req.query or "").strip()
    if not q:
        base = select(Candidate).where(and_(*where))
        total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
        rows = db.scalars(
            base.order_by(Candidate.overall_score.desc().nulls_last(), Candidate.id.desc())
            .limit(req.limit)
            .offset(req.offset)
        ).all()
        return total, [(c, None) for c in rows], "filters"

    hits, semantic = hybrid_hits(db, llm, ws, user_id, q)
    allowed = (
        set(
            db.scalars(
                select(Candidate.id).where(
                    and_(*where), Candidate.id.in_([h.candidate_id for h in hits])
                )
            )
        )
        if hits
        else set()
    )
    ranked = [h for h in hits if h.candidate_id in allowed]
    page = ranked[req.offset : req.offset + req.limit]
    by_id = {
        c.id: c
        for c in db.scalars(
            select(Candidate).where(Candidate.id.in_([h.candidate_id for h in page]))
        )
    }
    return (
        len(ranked),
        [(by_id[h.candidate_id], h) for h in page],
        ("semantic" if semantic else "keyword"),
    )
