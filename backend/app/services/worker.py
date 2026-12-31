"""Runs queued work. Each job's changes and its "done" mark commit together, so a crash
mid-job leaves the job claimable again (after the lease) with nothing half-written."""

import hashlib
import hmac
import logging
import time
from collections.abc import Callable
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.db import get_sessionmaker
from app.services import accounts, candidates, coach, mail, queue
from app.services.ai.gemini import AIUnavailable
from app.services.storage import StorageUnavailable
from app.services.worker_deps import WorkerDeps

log = logging.getLogger(__name__)

Handler = Callable[[Session, dict[str, Any], WorkerDeps], None]
FailureHook = Callable[[Session, dict[str, Any], str], None]


def check_mail(db: Session, payload: dict[str, Any], deps: WorkerDeps) -> None:
    deps.mailer.check()


HANDLERS: dict[str, Handler] = {
    candidates.PROCESS: candidates.process_candidate,
    candidates.DELETE_OBJECTS: candidates.delete_objects,
    accounts.FORGET_DELETED: accounts.forget_deleted,
    coach.PARSE: coach.parse_cv,
    coach.ASSESS: coach.assess,
    coach.TAILOR: coach.tailor,
    coach.FILL: coach.fill_profile,
    coach.IMPROVE: coach.improve_wording,
    mail.CHECK: check_mail,
}
# Called once a job is given up on, to tell the user (e.g. mark the candidate failed).
ON_FAILURE: dict[str, FailureHook] = {
    candidates.PROCESS: candidates.fail_candidate,
    coach.PARSE: coach.fail_parse,
    coach.ASSESS: coach.fail_assessment,
    coach.TAILOR: coach.fail_tailor,
    coach.FILL: coach.fail_fill,
    coach.IMPROVE: coach.fail_wording,
}
GENERIC_FAILURE = candidates.GENERIC_FAILURE

SIGNATURE_MAX_AGE_S = 300


def wake_signature(secret: str, timestamp: str) -> str:
    return hmac.new(secret.encode(), f"wake.{timestamp}".encode(), hashlib.sha256).hexdigest()


def verify_wake(secret: str, timestamp: str | None, signature: str | None, now: float) -> bool:
    if not secret or not timestamp or not signature or not timestamp.isdigit():
        return False
    if abs(now - int(timestamp)) > SIGNATURE_MAX_AGE_S:
        return False
    return hmac.compare_digest(wake_signature(secret, timestamp), signature.lower())


def _give_up(session: Session, job: queue.Claimed, internal: str, user_message: str) -> None:
    queue.mark_dead(session, job.id, internal)
    hook = ON_FAILURE.get(job.kind)
    if hook is not None:
        hook(session, job.payload, user_message)


def run_one(deps: WorkerDeps) -> bool:
    """Claim and run one job. Returns False when nothing is due."""
    sm = get_sessionmaker()
    with sm() as session, session.begin():
        job = queue.claim(session)
    if job is None:
        return False

    if job.attempts > job.max_attempts:  # a lease expired on the final attempt
        with sm() as session, session.begin():
            _give_up(session, job, "lease expired on final attempt", GENERIC_FAILURE)
        return True

    handler = HANDLERS.get(job.kind)
    try:
        if handler is None:
            raise queue.Permanent(f"unknown job kind {job.kind!r}")
        # Handlers may commit checkpoints along the way; the final commit marks the job done.
        with sm() as session:
            try:
                handler(session, job.payload, deps)
                queue.mark_done(session, job.id)
                session.commit()
            except BaseException:
                session.rollback()
                raise
        return True
    except queue.Permanent as exc:
        log.info("job %s (%s) failed permanently: %s", job.id, job.kind, exc)
        with sm() as session, session.begin():
            _give_up(session, job, str(exc), str(exc))
    except queue.Defer as exc:
        log.info("job %s (%s) deferred: %s", job.id, job.kind, exc)
        with sm() as session, session.begin():
            queue.defer(session, job.id, f"{queue.DEFER_PREFIX}{exc}", exc.until)
    except Exception as exc:
        expected = isinstance(
            exc, queue.Retry | AIUnavailable | StorageUnavailable | mail.MailUnavailable
        )
        (log.warning if expected else log.exception)(
            "job %s (%s) attempt %s/%s failed: %s",
            job.id,
            job.kind,
            job.attempts,
            job.max_attempts,
            exc,
        )
        internal = f"{type(exc).__name__}: {exc}"
        with sm() as session, session.begin():
            if job.attempts >= job.max_attempts:
                _give_up(session, job, internal, GENERIC_FAILURE)
            else:
                queue.retry_later(session, job.id, internal, queue.backoff(job.attempts))
    return True


def drain(deps: WorkerDeps, *, budget_s: float, max_jobs: int = 200) -> tuple[int, bool]:
    """Run due jobs until none are left, the time budget is spent, or max_jobs ran.
    Returns (jobs run, whether it stopped early with work possibly left)."""
    deadline = time.monotonic() + budget_s
    done = 0
    while done < max_jobs and time.monotonic() < deadline:
        if not run_one(deps):
            return done, False
        done += 1
    return done, True


def request_wake() -> None:
    """Ask Supabase to ping the worker again (chains long batches without waiting for the
    minute sweep). Does nothing where the wake-up hook isn't configured."""
    with get_sessionmaker()() as session, session.begin():
        session.execute(text("SELECT ot_private.wake_worker(true)"))
