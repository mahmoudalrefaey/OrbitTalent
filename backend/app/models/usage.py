from uuid import UUID

from sqlalchemy import BigInteger, ForeignKey, Identity, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, Timestamped


class QuotaCounter(Base):
    """Atomic usage counters: one row per (scope, key, metric, period)."""

    __tablename__ = "quota_counters"

    scope: Mapped[str] = mapped_column(String(16), primary_key=True)  # workspace|user|global
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    metric: Mapped[str] = mapped_column(String(40), primary_key=True)
    period: Mapped[str] = mapped_column(String(20), primary_key=True)  # e.g. 2026-12-27
    used: Mapped[int] = mapped_column(Integer, nullable=False)


class UsageRecord(Timestamped, Base):
    """One row per AI call, always attributed to its owner (audit BUG-03)."""

    __tablename__ = "usage_records"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    workspace_id: Mapped[int | None] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[UUID | None] = mapped_column(index=True)
    purpose: Mapped[str] = mapped_column(String(40), nullable=False)
    model: Mapped[str] = mapped_column(String(60), nullable=False)
    input_tokens: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    output_tokens: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    thinking_tokens: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
