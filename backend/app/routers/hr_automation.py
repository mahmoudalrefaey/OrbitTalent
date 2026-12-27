from fastapi import APIRouter, Response, status
from sqlalchemy import select

from app.core.errors import not_found
from app.models import AutomationRule, Candidate
from app.routers.hr_jobs import get_job
from app.schemas.pipeline import ApplyResult, ApplyRules, RuleIn, RuleOut
from app.services import automation
from app.tenancy import DB, HR, HRContext

router = APIRouter(prefix="/hr/automation-rules", tags=["hr: automation"])


def _get(db: DB, ctx: HRContext, rule_id: int) -> AutomationRule:
    rule = db.scalar(
        select(AutomationRule).where(
            AutomationRule.id == rule_id, AutomationRule.workspace_id == ctx.workspace_id
        )
    )
    if rule is None:
        raise not_found("Rule not found")
    return rule


def _out(r: AutomationRule) -> RuleOut:
    return RuleOut.model_validate(r, from_attributes=True)


def _apply_body(db: DB, ctx: HRContext, rule: AutomationRule, body: RuleIn) -> None:
    if body.job_id is not None:
        get_job(db, ctx, body.job_id)  # 404 for another workspace's job (audit fix)
    rule.name = body.name
    rule.job_id = body.job_id
    rule.trigger_json = [c.model_dump() for c in body.trigger_json]
    rule.action_json = body.action_json.model_dump(exclude_none=True)
    rule.enabled = body.enabled
    rule.priority = body.priority


@router.get("", response_model=list[RuleOut])
def list_rules(ctx: HR, db: DB, job_id: int | None = None) -> list[RuleOut]:
    q = select(AutomationRule).where(AutomationRule.workspace_id == ctx.workspace_id)
    if job_id is not None:
        q = q.where((AutomationRule.job_id == job_id) | AutomationRule.job_id.is_(None))
    rows = db.scalars(q.order_by(AutomationRule.priority.desc(), AutomationRule.id))
    return [_out(r) for r in rows]


@router.post("", response_model=RuleOut, status_code=status.HTTP_201_CREATED)
def create_rule(body: RuleIn, ctx: HR, db: DB) -> RuleOut:
    rule = AutomationRule(workspace_id=ctx.workspace_id)
    _apply_body(db, ctx, rule, body)
    db.add(rule)
    db.flush()
    return _out(rule)


@router.put("/{rule_id}", response_model=RuleOut)
def update_rule(rule_id: int, body: RuleIn, ctx: HR, db: DB) -> RuleOut:
    rule = _get(db, ctx, rule_id)
    _apply_body(db, ctx, rule, body)
    db.flush()
    return _out(rule)


@router.delete("/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_rule(rule_id: int, ctx: HR, db: DB) -> Response:
    db.delete(_get(db, ctx, rule_id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/apply", response_model=ApplyResult)
def apply_rules(body: ApplyRules, ctx: HR, db: DB) -> ApplyResult:
    """Run enabled rules over a job's finished (scored or filtered) candidates."""
    job = get_job(db, ctx, body.job_id)
    rules = automation.rules_for(db, ctx.workspace_id, job.id, body.rule_ids)
    matched: list[int] = []
    for cand in db.scalars(
        select(Candidate)
        .where(
            Candidate.workspace_id == ctx.workspace_id,
            Candidate.job_id == job.id,
            Candidate.score_status.in_(("scored", "filtered_out")),
        )
        .order_by(Candidate.id)
    ):
        if automation.run(db, cand, rules) is not None:
            matched.append(cand.id)
    return ApplyResult(applied=len(matched), matched_candidate_ids=matched)
