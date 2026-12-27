from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Identity,
    Index,
    Integer,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, Timestamped

QUEUE_STATUSES = ("queued", "running", "done", "dead")


class QueueJob(Timestamped, Base):
    """Background work. Producers insert rows; Supabase (pg_net on insert, pg_cron every
    minute) pings the API's worker endpoint, which claims rows with SKIP LOCKED."""

    __tablename__ = "jobs_queue"
    __table_args__ = (
        CheckConstraint("status in ('queued', 'running', 'done', 'dead')", name="status"),
        Index("ix_jobs_queue_due", "status", "run_after"),
        # At most one live (queued or running) job per dedupe key, e.g. one per candidate.
        Index(
            "uq_jobs_queue_live_dedupe",
            "dedupe_key",
            unique=True,
            postgresql_where=text("status in ('queued', 'running')"),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    kind: Mapped[str] = mapped_column(String(40), nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    dedupe_key: Mapped[str | None] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="queued")
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    max_attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default="5")
    run_after: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    locked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
