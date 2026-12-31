"""Usage limits stored in Postgres (never keyed on client-supplied headers; audit SEC-01).

Counters are updated in their own short transaction so a slow AI call never holds a lock on
a shared counter. If the AI call then fails, the units are refunded.
"""

from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import update
from sqlalchemy.dialects.postgresql import insert

from app.core.config import get_settings
from app.core.db import get_sessionmaker
from app.models import QuotaCounter


@dataclass(frozen=True)
class Limit:
    scope: str  # workspace | user | global
    key: str
    metric: str
    period: str
    limit: int
    message: str


def day() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%d")


def month() -> str:
    return datetime.now(UTC).strftime("%Y-%m")


def minute() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M")


def _consume_one(session, lim: Limit, amount: int) -> bool:
    if amount > lim.limit:
        return False
    stmt = (
        insert(QuotaCounter)
        .values(scope=lim.scope, key=lim.key, metric=lim.metric, period=lim.period, used=amount)
        .on_conflict_do_update(
            index_elements=["scope", "key", "metric", "period"],
            set_={"used": QuotaCounter.used + amount},
            where=QuotaCounter.used + amount <= lim.limit,
        )
        .returning(QuotaCounter.used)
    )
    return session.execute(stmt).scalar_one_or_none() is not None


def consume(limits: list[Limit], amount: int = 1) -> None:
    """Take `amount` units from every limit, or none of them. Raises 429 when any is full."""
    with get_sessionmaker()() as session, session.begin():
        for lim in limits:
            if not _consume_one(session, lim, amount):
                session.rollback()
                raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, detail=lim.message)


def refund(limits: list[Limit], amount: int = 1) -> None:
    with get_sessionmaker()() as session, session.begin():
        for lim in limits:
            session.execute(
                update(QuotaCounter)
                .where(
                    QuotaCounter.scope == lim.scope,
                    QuotaCounter.key == lim.key,
                    QuotaCounter.metric == lim.metric,
                    QuotaCounter.period == lim.period,
                )
                .values(used=QuotaCounter.used - amount)
            )


@contextmanager
def reserved(limits: list[Limit], amount: int = 1) -> Iterator[None]:
    """Reserve units for the duration of an AI call; refund them if the call raises."""
    consume(limits, amount)
    try:
        yield
    except BaseException:
        refund(limits, amount)
        raise


def workspace_ai_limits(workspace_id: int) -> list[Limit]:
    """Limits for AI calls made on a workspace's behalf by the background worker."""
    s = get_settings()
    today = day()
    return [
        Limit(
            "workspace",
            str(workspace_id),
            "ai_calls",
            today,
            s.quota_workspace_ai_calls_per_day,
            "Your workspace has used today's AI allowance. It resets at midnight UTC.",
        ),
        Limit(
            "global",
            "all",
            "ai_calls",
            today,
            s.quota_global_ai_calls_per_day,
            "Orbit Talent's AI is at capacity for today. Please try again tomorrow.",
        ),
    ]


def cv_upload_limit(workspace_id: int) -> Limit:
    # Counted per accepted upload, not per live candidate, so deleting CVs never frees
    # quota (audit fix).
    s = get_settings()
    return Limit(
        "workspace",
        str(workspace_id),
        "cv_uploads",
        month(),
        s.quota_workspace_cv_uploads_per_month,
        f"Your workspace has reached this month's limit of "
        f"{s.quota_workspace_cv_uploads_per_month} CV uploads.",
    )


def hr_ai_limits(
    workspace_id: int,
    user_id: str,
    *,
    per_minute_metric: str | None = None,
    per_minute_limit: int | None = None,
) -> list[Limit]:
    s = get_settings()
    ws, glob = workspace_ai_limits(workspace_id)
    limits = [
        ws,
        Limit(
            "user",
            user_id,
            "ai_calls",
            day(),
            s.quota_user_ai_calls_per_day,
            "You've used today's AI allowance. It resets at midnight UTC.",
        ),
        glob,
    ]
    if per_minute_metric:
        limits.insert(
            0,
            Limit(
                "user",
                user_id,
                per_minute_metric,
                minute(),
                per_minute_limit or s.rate_extract_per_minute,
                "Too many requests. Wait a minute and try again.",
            ),
        )
    return limits


def user_ai_limits(user_id: str) -> list[Limit]:
    """Limits for AI calls made on a job seeker's behalf (coach)."""
    s = get_settings()
    today = day()
    return [
        Limit(
            "user",
            user_id,
            "ai_calls",
            today,
            s.quota_user_ai_calls_per_day,
            "You've used today's AI allowance. It resets at midnight UTC.",
        ),
        Limit(
            "global",
            "all",
            "ai_calls",
            today,
            s.quota_global_ai_calls_per_day,
            "Orbit Talent's AI is at capacity for today. Please try again tomorrow.",
        ),
    ]


def coach_assessment_limit(user_id: str) -> Limit:
    n = get_settings().quota_coach_assessments_per_month
    return Limit(
        "user",
        user_id,
        "coach_assessments",
        month(),
        n,
        f"You've used this month's {n} free assessments. They reset on the 1st.",
    )


def coach_tailoring_limit(user_id: str) -> Limit:
    n = get_settings().quota_coach_tailorings_per_month
    return Limit(
        "user",
        user_id,
        "coach_tailorings",
        month(),
        n,
        f"You've used this month's {n} free tailorings. They reset on the 1st.",
    )


def export_limit(user_id: str) -> Limit:
    # Each copy reads every CV file from storage again.
    return Limit(
        "user",
        user_id,
        "data_exports",
        day(),
        5,
        "You've downloaded your data 5 times today. You can do it again tomorrow.",
    )


def cv_maker_limit(user_id: str) -> Limit:
    # Free and without AI: this only stops someone from keeping the server busy.
    n = get_settings().quota_cv_maker_per_day
    return Limit(
        "user",
        user_id,
        "cv_maker",
        day(),
        n,
        f"You've changed your CV {n} times today. You can go on tomorrow.",
    )


def cv_wording_limit(user_id: str) -> Limit:
    n = get_settings().quota_cv_wordings_per_month
    return Limit(
        "user",
        user_id,
        "cv_wordings",
        month(),
        n,
        f"You've used this month's {n} free AI improvements. They reset on the 1st. "
        "You can still make CVs with your own words.",
    )


def contact_limits(user_id: str) -> list[Limit]:
    # The daily totals keep contact messages from using up the emails that sign-up needs.
    s = get_settings()
    return [
        Limit(
            "user",
            user_id,
            "contact_messages",
            day(),
            s.quota_contact_user_per_day,
            f"You've sent {s.quota_contact_user_per_day} messages today. "
            "You can write again tomorrow.",
        ),
        _contact_total("contact_signed_in", s.quota_contact_signed_in_per_day),
    ]


def contact_signed_out_limit() -> Limit:
    return _contact_total("contact_signed_out", get_settings().quota_contact_signed_out_per_day)


def _contact_total(metric: str, limit: int) -> Limit:
    message = "We've had a lot of messages today. Please try again tomorrow."
    return Limit("global", "all", metric, day(), limit, message)
