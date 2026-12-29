"""Postgres work queue.

Producers call `enqueue` inside their own transaction, so work is queued if and only if the
change that needs it commits. An insert trigger asks Supabase (pg_net) to ping the worker
endpoint, and a pg_cron job pings it every minute while due or stuck work exists. The worker
claims rows with FOR UPDATE SKIP LOCKED, so concurrent wake-ups never take the same job.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, Literal

from sqlalchemy import func, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import QueueJob

# A running job whose worker vanished (crash, timeout, redeploy) is claimable again after
# this long. Keep in step with the interval in ot_private.wake_worker (migration 0003).
LEASE = timedelta(minutes=5)
BACKOFF_BASE = timedelta(seconds=30)
BACKOFF_MAX = timedelta(minutes=15)


class Retry(Exception):  # noqa: N818 - control-flow signal, not an error type
    """Transient problem: try again later (counts as an attempt)."""


class Defer(Exception):  # noqa: N818
    """Not now, e.g. a quota is full: try again at `until` (does not count as an attempt)."""

    def __init__(self, message: str, until: timedelta) -> None:
        super().__init__(message)
        self.until = until


class Permanent(Exception):  # noqa: N818
    """Retrying won't help. The message is safe to show to the user."""


@dataclass(frozen=True)
class Claimed:
    id: int
    kind: str
    payload: dict[str, Any]
    attempts: int
    max_attempts: int


WaitReason = Literal["ai_busy", "quota", "retrying"]
DEFER_PREFIX = "Defer: "


@dataclass(frozen=True)
class Waiting:
    """A queued job that already failed or was postponed, and when it runs next."""

    reason: WaitReason
    retry_at: datetime
    attempt: int
    max_attempts: int


def _reason(last_error: str) -> WaitReason:
    if last_error.startswith(DEFER_PREFIX):
        return "quota"
    if last_error.startswith("AIUnavailable:"):
        return "ai_busy"
    return "retrying"


def waiting(db: Session, keys: Iterable[str]) -> dict[str, Waiting]:
    """For each dedupe key whose live job is waiting to try again, why and until when.
    Keys with no live job, or whose job hasn't failed yet, are left out."""
    keys = list(dict.fromkeys(keys))
    if not keys:
        return {}
    rows = db.execute(
        select(
            QueueJob.dedupe_key,
            QueueJob.last_error,
            QueueJob.run_after,
            QueueJob.attempts,
            QueueJob.max_attempts,
        ).where(
            QueueJob.dedupe_key.in_(keys),
            QueueJob.status == "queued",
            QueueJob.last_error != "",
        )
    ).all()
    return {
        key: Waiting(_reason(err), run_after, attempts, max_attempts)
        for key, err, run_after, attempts, max_attempts in rows
    }


def enqueue(
    db: Session,
    kind: str,
    payload: dict[str, Any],
    *,
    dedupe_key: str | None = None,
    max_attempts: int = 5,
    delay: timedelta = timedelta(0),
) -> None:
    """Queue work, to run after `delay`. With a dedupe_key, does nothing if that key is already
    queued or running."""
    stmt = insert(QueueJob).values(
        kind=kind,
        payload=payload,
        dedupe_key=dedupe_key,
        max_attempts=max_attempts,
        run_after=func.now() + delay,
    )
    if dedupe_key is not None:
        stmt = stmt.on_conflict_do_nothing(
            index_elements=["dedupe_key"], index_where=text("status in ('queued', 'running')")
        )
    db.execute(stmt)


def enqueue_many(
    db: Session, kind: str, items: list[tuple[dict[str, Any], str | None]], *, max_attempts: int = 5
) -> None:
    """Queue several jobs in one statement (one wake-up ping instead of one per job)."""
    if not items:
        return
    stmt = insert(QueueJob).values(
        [
            {"kind": kind, "payload": p, "dedupe_key": k, "max_attempts": max_attempts}
            for p, k in items
        ]
    )
    stmt = stmt.on_conflict_do_nothing(
        index_elements=["dedupe_key"], index_where=text("status in ('queued', 'running')")
    )
    db.execute(stmt)


_CLAIM = text(
    """
    UPDATE jobs_queue
       SET status = 'running', locked_at = now(), attempts = attempts + 1
     WHERE id = (
       SELECT id FROM jobs_queue
        WHERE (status = 'queued' AND run_after <= now())
           OR (status = 'running' AND locked_at < now() - make_interval(secs => :lease))
        ORDER BY run_after, id
        FOR UPDATE SKIP LOCKED
        LIMIT 1
     )
    RETURNING id, kind, payload, attempts, max_attempts
    """
)


def claim(db: Session) -> Claimed | None:
    row = db.execute(_CLAIM, {"lease": LEASE.total_seconds()}).one_or_none()
    return Claimed(*row) if row else None


def backoff(attempts: int) -> timedelta:
    return min(BACKOFF_BASE * 2 ** max(attempts - 1, 0), BACKOFF_MAX)


def _set(db: Session, job_id: int, **values: Any) -> None:
    db.query(QueueJob).filter(QueueJob.id == job_id).update(values, synchronize_session=False)


def mark_done(db: Session, job_id: int) -> None:
    _set(db, job_id, status="done", locked_at=None, last_error="")


def mark_dead(db: Session, job_id: int, error: str) -> None:
    _set(db, job_id, status="dead", locked_at=None, last_error=error[:2000])


def retry_later(db: Session, job_id: int, error: str, delay: timedelta) -> None:
    _set(
        db,
        job_id,
        status="queued",
        locked_at=None,
        last_error=error[:2000],
        run_after=func.now() + delay,
    )


def defer(db: Session, job_id: int, reason: str, delay: timedelta) -> None:
    _set(
        db,
        job_id,
        status="queued",
        locked_at=None,
        last_error=reason[:2000],
        run_after=func.now() + delay,
        attempts=QueueJob.attempts - 1,
    )
