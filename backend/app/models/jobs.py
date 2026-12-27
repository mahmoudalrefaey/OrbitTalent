from datetime import datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Identity,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, Timestamped

EMBEDDING_DIMS = 768

JOB_STATUSES = ("draft", "ready", "archived")
REQUIREMENT_KINDS = ("required_skill", "preferred_skill", "must_have")


class Job(Timestamped, Base):
    __tablename__ = "jobs"
    __table_args__ = (CheckConstraint("status in ('draft', 'ready', 'archived')", name="status"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    workspace_id: Mapped[int] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    jd_text: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="draft")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class JobCriteria(Base):
    """What HR is looking for. Shape matches the frontend's Criteria type."""

    __tablename__ = "job_criteria"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    job_id: Mapped[int] = mapped_column(
        ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    required_skills: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False)
    preferred_skills: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False)
    min_years: Mapped[int] = mapped_column(Integer, nullable=False)
    must_haves: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False)
    weights: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    geo_allow: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False)
    geo_block: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False)
    min_degree: Mapped[str | None] = mapped_column(String(40))
    preferred_universities: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False)
    min_experience: Mapped[int | None] = mapped_column(Integer)
    max_experience: Mapped[int | None] = mapped_column(Integer)
    ranking_weights: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class JobRequirement(Base):
    """One matchable requirement (a skill or must-have), embedded for hybrid matching (T1)."""

    __tablename__ = "job_requirements"
    __table_args__ = (
        CheckConstraint("kind in ('required_skill', 'preferred_skill', 'must_have')", name="kind"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    workspace_id: Mapped[int] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    job_id: Mapped[int] = mapped_column(
        ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    weight: Mapped[float] = mapped_column(Float, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    embedding: Mapped[list[float] | None] = mapped_column(Vector(EMBEDDING_DIMS))
    embedding_model: Mapped[str | None] = mapped_column(String(60))
