"""T1: per-requirement hybrid matching of a CV's chunks.

For each requirement, chunks are ranked twice: by embedding cosine similarity and by
Postgres full-text rank. Reciprocal rank fusion (RRF) picks the evidence chunk. Coverage is
1.0 when the requirement's words appear (stemmed full-text match), otherwise the best cosine
mapped onto [sim_floor, sim_full] (calibrated on gemini-embedding-001, 768 dims).
"""

import math
from collections.abc import Sequence
from dataclasses import dataclass

from app.services.parsing import excerpt

RRF_K = 60
CATEGORY = {
    "required_skill": "required_skills",
    "preferred_skill": "preferred_skills",
    "must_have": "must_haves",
}


@dataclass(frozen=True)
class Requirement:
    id: int
    kind: str
    text: str
    weight: float
    embedding: Sequence[float]


@dataclass(frozen=True)
class ChunkIn:
    id: int
    section: str
    text: str
    embedding: Sequence[float]


@dataclass(frozen=True)
class Lexical:
    """Full-text result for one (requirement, chunk) pair."""

    requirement_id: int
    chunk_id: int
    rank: float
    matched: bool


@dataclass(frozen=True)
class Coverage:
    requirement_id: int
    kind: str
    text: str
    coverage: float
    similarity: float
    lexical: bool
    evidence: str
    section: str


@dataclass(frozen=True)
class HybridResult:
    match_pct: float
    coverage: list[Coverage]


def cosine(a: Sequence[float], b: Sequence[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(y * y for y in b)) or 1.0
    return dot / (na * nb)


def _ranks(scores: dict[int, float]) -> dict[int, int]:
    ordered = sorted(scores, key=lambda k: scores[k], reverse=True)
    return {cid: i + 1 for i, cid in enumerate(ordered)}


def match(
    requirements: list[Requirement],
    chunks: list[ChunkIn],
    lexical: list[Lexical],
    *,
    weights: dict[str, float],
    sim_floor: float,
    sim_full: float,
    evidence_chars: int = 280,
) -> HybridResult:
    lex_by_req: dict[int, dict[int, Lexical]] = {}
    for lx in lexical:
        lex_by_req.setdefault(lx.requirement_id, {})[lx.chunk_id] = lx

    out: list[Coverage] = []
    for req in requirements:
        if not chunks:
            out.append(Coverage(req.id, req.kind, req.text, 0.0, 0.0, False, "", ""))
            continue
        sims = {c.id: cosine(req.embedding, c.embedding) for c in chunks}
        lex = lex_by_req.get(req.id, {})
        lex_scores = {cid: lx.rank for cid, lx in lex.items() if lx.rank > 0}
        vec_rank = _ranks(sims)
        lex_rank = _ranks(lex_scores)
        fused = {
            c.id: 1 / (RRF_K + vec_rank[c.id])
            + (1 / (RRF_K + lex_rank[c.id]) if c.id in lex_rank else 0.0)
            for c in chunks
        }
        best_id = max(fused, key=lambda k: fused[k])
        best = next(c for c in chunks if c.id == best_id)
        top_sim = max(sims.values())
        lexical_hit = any(lx.matched for lx in lex.values())
        semantic = min(max((top_sim - sim_floor) / (sim_full - sim_floor), 0.0), 1.0)
        out.append(
            Coverage(
                requirement_id=req.id,
                kind=req.kind,
                text=req.text,
                coverage=round(1.0 if lexical_hit else semantic, 3),
                similarity=round(top_sim, 4),
                lexical=lexical_hit,
                evidence=excerpt(best.text, evidence_chars),
                section=best.section,
            )
        )
    return HybridResult(match_pct=_weighted_pct(out, requirements, weights), coverage=out)


def _weighted_pct(cov: list[Coverage], reqs: list[Requirement], weights: dict[str, float]) -> float:
    """Average coverage per category (requirement weights inside a category), then the
    job's category weights, renormalised over the categories that have requirements."""
    by_cat: dict[str, list[tuple[float, float]]] = {}
    for c, r in zip(cov, reqs, strict=True):
        by_cat.setdefault(CATEGORY[r.kind], []).append((c.coverage, r.weight))
    total_w = 0.0
    acc = 0.0
    for cat, items in by_cat.items():
        w = float(weights.get(cat, 0.0))
        if w <= 0:
            continue
        wsum = sum(rw for _, rw in items) or 1.0
        acc += w * sum(cv * rw for cv, rw in items) / wsum
        total_w += w
    return round(100 * acc / total_w, 1) if total_w else 0.0
