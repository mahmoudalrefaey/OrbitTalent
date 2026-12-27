"""Insights for a job and for the whole workspace, plus a formula-safe CSV export."""

import csv
import io
from collections import Counter, defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Candidate, Job, JobCriteria, StageEvent
from app.schemas.insights import (
    Analytics,
    FunnelStage,
    JobSummary,
    KeywordCount,
    Overview,
    SkillGap,
)

FUNNEL = [
    "new",
    "ai_screened",
    "qualified",
    "shortlisted",
    "assessment_pending",
    "assessment_passed",
    "interview_scheduled",
    "interview_passed",
    "final_review",
    "offer_sent",
    "hired",
]
_FUNNEL_INDEX = {s: i for i, s in enumerate(FUNNEL)}
BUCKETS = [f"{lo}-{lo + 10}" for lo in range(0, 100, 10)]


def _avg(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 1) if values else None


def score_bucket(score: float) -> str:
    # 0-10, 10-20, ..., 90-100; 100 belongs to the last bucket (audit fix).
    return BUCKETS[min(int(score // 10), 9)]


def funnel(db: Session, ws: int, cands: list[Candidate]) -> list[FunnelStage]:
    """How many candidates *reached* each stage: the furthest funnel stage in their history
    counts, so rejected or withdrawn candidates still count for the stages they passed
    (audit fix)."""
    furthest: dict[int, int] = {c.id: _FUNNEL_INDEX.get(c.stage, 0) for c in cands}
    if cands:
        for cid, stage in db.execute(
            select(StageEvent.candidate_id, StageEvent.to_stage).where(
                StageEvent.workspace_id == ws,
                StageEvent.candidate_id.in_([c.id for c in cands]),
            )
        ):
            if stage in _FUNNEL_INDEX:
                furthest[cid] = max(furthest[cid], _FUNNEL_INDEX[stage])
    out: list[FunnelStage] = []
    prev: int | None = None
    for i, stage in enumerate(FUNNEL):
        count = sum(1 for v in furthest.values() if v >= i)
        conv = round(count / prev, 3) if prev else None
        out.append(FunnelStage(stage=stage, count=count, conversion_from_prev=conv))
        prev = count
    return out


def skill_gaps(
    cands: list[Candidate], required: list[str], preferred: list[str] = ()
) -> list[SkillGap]:
    finished = [c for c in cands if c.score_status in ("scored", "filtered_out")]
    must = {s.casefold() for s in required}
    out = []
    for skill in [*required, *(p for p in preferred if p.casefold() not in must)]:
        key = skill.casefold()
        missing = [c.id for c in finished if key in {k.casefold() for k in c.missing_keywords}]
        if missing:
            out.append(
                SkillGap(
                    keyword=skill,
                    required=key in must,
                    count=len(missing),
                    pct=round(100 * len(missing) / len(finished), 1),
                    example_candidate_ids=missing[:3],
                )
            )
    return sorted(out, key=lambda g: g.count, reverse=True)


def job_analytics(db: Session, ws: int, job: Job) -> Analytics:
    cands = list(
        db.scalars(
            select(Candidate).where(Candidate.workspace_id == ws, Candidate.job_id == job.id)
        )
    )
    crit = db.scalar(select(JobCriteria).where(JobCriteria.job_id == job.id))
    scored = [c for c in cands if c.score_status == "scored"]
    status = Counter(c.score_status for c in cands)
    missing = Counter(k for c in cands for k in c.missing_keywords)
    dist = dict.fromkeys(BUCKETS, 0)
    for c in scored:
        if c.overall_score is not None:
            dist[score_bucket(c.overall_score)] += 1
    return Analytics(
        job_id=job.id,
        total=len(cands),
        scored=status["scored"],
        pending=status["pending"] + status["processing"],
        filtered_out=status["filtered_out"],
        failed=status["failed"],
        avg_overall_score=_avg([c.overall_score for c in scored if c.overall_score is not None]),
        avg_ats_score=_avg([c.ats_score for c in scored if c.ats_score is not None]),
        avg_job_match_pct=_avg([c.job_match_pct for c in cands if c.job_match_pct is not None]),
        stage_counts=dict(Counter(c.stage for c in cands)),
        top_missing_keywords=[KeywordCount(keyword=k, count=n) for k, n in missing.most_common(10)],
        skill_gaps=skill_gaps(
            cands,
            crit.required_skills if crit else [],
            crit.preferred_skills if crit else [],
        ),
        funnel=funnel(db, ws, cands),
        score_distribution=dist,
        by_country=dict(Counter(c.country for c in cands if c.country)),
        by_city=dict(Counter(c.city for c in cands if c.city)),
        rejection_reasons=dict(Counter(c.rejection_reason for c in cands if c.rejection_reason)),
        tier_distribution={
            str(k): v
            for k, v in sorted(
                Counter(
                    c.tier_reached for c in cands if c.score_status in ("scored", "filtered_out")
                ).items()
            )
        },
        cache_hit_rate=round(sum(c.cache_hit for c in scored) / len(scored), 3) if scored else 0.0,
        est_total_cost_usd=round(sum(c.est_cost_usd for c in cands), 6),
    )


def overview(db: Session, ws: int) -> Overview:
    jobs = list(
        db.scalars(select(Job).where(Job.workspace_id == ws).order_by(Job.created_at.desc()))
    )
    cands = list(db.scalars(select(Candidate).where(Candidate.workspace_id == ws)))
    by_job: dict[int, list[Candidate]] = defaultdict(list)
    for c in cands:
        by_job[c.job_id].append(c)
    finished = [c for c in cands if c.score_status in ("scored", "filtered_out")]
    missing = Counter(k for c in finished for k in c.missing_keywords)
    crits = db.scalars(select(JobCriteria).where(JobCriteria.job_id.in_([j.id for j in jobs])))
    must = {s.casefold() for cr in crits for s in cr.required_skills}
    gaps = []
    for k, n in missing.most_common(10):
        ids = [c.id for c in finished if k in c.missing_keywords][:3]
        gaps.append(
            SkillGap(
                keyword=k,
                required=k.casefold() in must,
                count=n,
                pct=round(100 * n / len(finished), 1),
                example_candidate_ids=ids,
            )
        )
    scores = [
        c.overall_score for c in cands if c.score_status == "scored" and c.overall_score is not None
    ]
    return Overview(
        total_jobs=len(jobs),
        active_jobs=sum(j.status == "ready" for j in jobs),
        total_candidates=len(cands),
        total_hired=sum(c.stage == "hired" for c in cands),
        total_rejected=sum(c.stage == "rejected" for c in cands),
        avg_overall_score=_avg(scores),
        top_missing_skills=gaps,
        by_country=dict(Counter(c.country for c in cands if c.country)),
        jobs=[
            JobSummary(
                id=j.id,
                title=j.title,
                status=j.status,
                total_candidates=len(by_job[j.id]),
                hired=sum(c.stage == "hired" for c in by_job[j.id]),
                rejected=sum(c.stage == "rejected" for c in by_job[j.id]),
                avg_overall_score=_avg(
                    [
                        c.overall_score
                        for c in by_job[j.id]
                        if c.score_status == "scored" and c.overall_score is not None
                    ]
                ),
            )
            for j in jobs
        ],
    )


# --------------------------------------------------------------------------- CSV

_FORMULA_START = ("=", "+", "-", "@", "\t", "\r", "\n")
CSV_COLUMNS = [
    "id",
    "filename",
    "stage",
    "score_status",
    "overall_score",
    "job_match_pct",
    "ats_score",
    "tier_reached",
    "experience_years",
    "education",
    "country",
    "city",
    "languages",
    "certifications",
    "matched_keywords",
    "missing_keywords",
    "rejection_reason",
    "reasoning",
    "created_at",
]


def csv_cell(value: object) -> str:
    """Spreadsheet-safe cell: text that a spreadsheet would run as a formula is prefixed
    with an apostrophe (CSV/formula injection)."""
    if value is None:
        return ""
    if isinstance(value, list):
        value = "; ".join(str(v) for v in value)
    s = str(value)
    return "'" + s if s.startswith(_FORMULA_START) else s


def export_csv(db: Session, ws: int, job: Job) -> str:
    cands = db.scalars(
        select(Candidate)
        .where(Candidate.workspace_id == ws, Candidate.job_id == job.id)
        .order_by(Candidate.overall_score.desc().nulls_last(), Candidate.id)
    )
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(CSV_COLUMNS)
    for c in cands:
        row = []
        for col in CSV_COLUMNS:
            v = getattr(c, col)
            if col == "created_at":
                v = v.isoformat()
            row.append(csv_cell(v))
        w.writerow(row)
    return buf.getvalue()
