"""Automation rules: IF all conditions hold THEN one action, applied in priority order.

Rules are validated when saved (app.schemas.pipeline.RuleIn). Evaluation still never raises
into scoring: a rule that can't be applied is skipped and logged (audit fix).
"""

import logging
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import AutomationRule, Candidate, JobCriteria
from app.schemas.pipeline import NUMERIC_FIELDS
from app.services.pipeline import TERMINAL, StageError, change_stage

log = logging.getLogger(__name__)

_CMP = {
    "lt": lambda a, b: a < b,
    "lte": lambda a, b: a <= b,
    "gt": lambda a, b: a > b,
    "gte": lambda a, b: a >= b,
    "eq": lambda a, b: a == b,
    "ne": lambda a, b: a != b,
}


def missing_required(c: Candidate, required: list[str]) -> int:
    """Required skills the CV doesn't show. Nice-to-haves never count (audit BUG-18)."""
    shown = {k.casefold() for k in c.matched_keywords or []}
    return len({r.casefold() for r in required} - shown)


def condition_holds(c: Candidate, cond: dict[str, Any], required: list[str] = ()) -> bool:
    op, field, value = cond.get("op"), cond.get("field"), cond.get("value")
    if op == "missing_count_gte":
        return missing_required(c, list(required)) >= float(value)
    actual = getattr(c, str(field), None) if field else None
    if actual is None:
        return False  # unknown values never satisfy a condition
    if field in NUMERIC_FIELDS:
        if op in ("in", "nin"):
            vals = {float(v) for v in value}
            return (float(actual) in vals) == (op == "in")
        return _CMP[op](float(actual), float(value))
    a = str(actual).casefold()
    if op in ("in", "nin"):
        return (a in {str(v).casefold() for v in value}) == (op == "in")
    return _CMP[op](a, str(value).casefold())


def matches(c: Candidate, rule: AutomationRule, required: list[str] = ()) -> bool:
    conds = rule.trigger_json or []
    return bool(conds) and all(condition_holds(c, cond, required) for cond in conds)


def rules_for(
    db: Session, workspace_id: int, job_id: int, rule_ids: list[int] | None = None
) -> list[AutomationRule]:
    q = select(AutomationRule).where(
        AutomationRule.workspace_id == workspace_id,
        AutomationRule.enabled.is_(True),
        or_(AutomationRule.job_id == job_id, AutomationRule.job_id.is_(None)),
    )
    if rule_ids:
        q = q.where(AutomationRule.id.in_(rule_ids))
    return list(db.scalars(q.order_by(AutomationRule.priority.desc(), AutomationRule.id)))


def apply_action(db: Session, c: Candidate, rule: AutomationRule) -> bool:
    action = rule.action_json or {}
    kind = action.get("type")
    reason = f"Automation: {rule.name}"
    if kind == "reject":
        return change_stage(
            db, c, "rejected", reason=reason, rejection_reason=action.get("reason"), rule_id=rule.id
        )
    if kind == "shortlist":
        return change_stage(db, c, "shortlisted", reason=reason, rule_id=rule.id)
    if kind == "move" and action.get("stage"):
        return change_stage(db, c, action["stage"], reason=reason, rule_id=rule.id)
    return False


def run(db: Session, c: Candidate, rules: list[AutomationRule]) -> AutomationRule | None:
    """Apply the first matching rule that changes the candidate's stage. Terminal stages
    (hired, rejected, withdrawn) are never touched by automation."""
    if c.stage in TERMINAL:
        return None
    required: list[str] = []
    if any(cond.get("op") == "missing_count_gte" for r in rules for cond in r.trigger_json or []):
        crit = db.scalar(select(JobCriteria).where(JobCriteria.job_id == c.job_id))
        required = list(crit.required_skills) if crit else []
    for rule in rules:
        try:
            if not matches(c, rule, required):
                continue
            with db.begin_nested():
                changed = apply_action(db, c, rule)
        except (StageError, KeyError, TypeError, ValueError) as exc:
            log.warning("automation rule %s skipped for candidate %s: %s", rule.id, c.id, exc)
            continue
        if changed:
            return rule
    return None
