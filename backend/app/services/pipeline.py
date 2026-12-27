"""Candidate stages: allowed moves and the history of every change."""

from uuid import UUID

from sqlalchemy.orm import Session

from app.models import Candidate, StageEvent

ACTIVE = (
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
)
TERMINAL = ("hired", "rejected", "withdrawn")


class StageError(ValueError):
    """The move isn't allowed. The message is safe to show."""


def allowed(from_stage: str, to_stage: str) -> bool:
    if from_stage in ACTIVE:
        return to_stage in ACTIVE or to_stage in TERMINAL
    if from_stage == "hired":
        return to_stage == "withdrawn"  # e.g. the person declined after accepting
    if from_stage in ("rejected", "withdrawn"):
        return to_stage in ACTIVE  # reopen
    return False


def record(
    db: Session,
    cand: Candidate,
    from_stage: str | None,
    to_stage: str,
    *,
    reason: str = "",
    rejection_reason: str | None = None,
    by_user_id: UUID | None = None,
    rule_id: int | None = None,
) -> None:
    db.add(
        StageEvent(
            workspace_id=cand.workspace_id,
            candidate_id=cand.id,
            from_stage=from_stage,
            to_stage=to_stage,
            reason=reason[:500],
            rejection_reason=rejection_reason,
            by_user_id=by_user_id,
            rule_id=rule_id,
        )
    )


def change_stage(
    db: Session,
    cand: Candidate,
    to_stage: str,
    *,
    reason: str = "",
    rejection_reason: str | None = None,
    by_user_id: UUID | None = None,
    rule_id: int | None = None,
) -> bool:
    """Move a candidate. Returns False if already there; raises StageError if not allowed."""
    current = cand.stage
    if current == to_stage:
        return False
    if not allowed(current, to_stage):
        raise StageError(f"Can't move a candidate from {current} to {to_stage}.")
    if to_stage == "rejected":
        rejection_reason = rejection_reason or "recruiter_decision"
        cand.rejection_reason = rejection_reason
    else:
        rejection_reason = None
        cand.rejection_reason = None
    cand.stage = to_stage
    record(
        db,
        cand,
        current,
        to_stage,
        reason=reason,
        rejection_reason=rejection_reason,
        by_user_id=by_user_id,
        rule_id=rule_id,
    )
    return True
