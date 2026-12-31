"""Candidate CV coach. Everything here is owned by one user (user_id) and never by an HR
workspace, so no HR query can reach it."""

from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Identity,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, Timestamped


class Assessment(Timestamped, Base):
    __tablename__ = "assessments"
    __table_args__ = (
        CheckConstraint("status in ('pending', 'processing', 'done', 'failed')", name="status"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(nullable=False, index=True)
    cv_document_id: Mapped[int] = mapped_column(
        ForeignKey("cv_documents.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # A re-assessment of a tailored CV points at the assessment it was tailored from.
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("assessments.id", ondelete="SET NULL"))
    job_title: Mapped[str] = mapped_column(String(200), nullable=False)
    jd_text: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="pending")
    error: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    criteria: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    requirements: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, server_default="[]"
    )
    match_pct: Mapped[float | None] = mapped_column(Float)
    fit_score: Mapped[float | None] = mapped_column(Float)
    coverage: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, server_default="[]"
    )
    keywords: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, server_default="{}")
    quick: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    review: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class CandidateProfile(Timestamped, Base):
    """What a job seeker confirmed about themselves. Private to them unless they switch sharing
    on; then anyone with the link sees the parts in `share_show`. No HR query reads it.
    Each section is JSON in the shape of app/schemas/profile.py."""

    __tablename__ = "candidate_profiles"

    user_id: Mapped[UUID] = mapped_column(primary_key=True)
    about: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, server_default="{}")
    work: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, server_default="[]")
    education: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, server_default="[]"
    )
    skills: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, server_default="{}")
    projects: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, server_default="[]"
    )
    achievements: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, server_default="[]"
    )
    wishes: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, server_default="{}")
    personal: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, server_default="{}")
    photo_path: Mapped[str | None] = mapped_column(Text)
    shared: Mapped[bool] = mapped_column(nullable=False, server_default="false")
    # Kept while sharing is off, so the same link works when it's switched on again.
    share_slug: Mapped[str | None] = mapped_column(String(32), unique=True)
    share_show: Mapped[list[str] | None] = mapped_column(JSONB(none_as_null=True))
    share_consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    share_consent_version: Mapped[str | None] = mapped_column(String(10))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class ProfileFill(Timestamped, Base):
    """Suggestions read from one CV, waiting for the person to check them. One per person, and
    gone with the CV."""

    __tablename__ = "profile_fills"
    __table_args__ = (
        CheckConstraint("status in ('pending', 'processing', 'ready', 'failed')", name="status"),
    )

    user_id: Mapped[UUID] = mapped_column(primary_key=True)
    document_id: Mapped[int] = mapped_column(
        ForeignKey("cv_documents.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="pending")
    error: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    suggested: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


class CVWording(Timestamped, Base):
    """Better words for the parts of someone's profile, used on the CVs made here. One row per
    person. `parts` maps a part ("summary", "work:<id>") to app/schemas/cv_maker.Worded; it counts
    only while `original` is still what the profile says."""

    __tablename__ = "cv_wordings"
    __table_args__ = (
        CheckConstraint("status in ('pending', 'processing', 'ready', 'failed')", name="status"),
    )

    user_id: Mapped[UUID] = mapped_column(primary_key=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="ready")
    error: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    parts: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, server_default="{}")


class TailoredCV(Timestamped, Base):
    """Proposed text-only edits to the candidate's own file, with their decisions."""

    __tablename__ = "tailored_cvs"
    __table_args__ = (
        CheckConstraint("status in ('pending', 'processing', 'ready', 'failed')", name="status"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(nullable=False, index=True)
    assessment_id: Mapped[int] = mapped_column(
        ForeignKey("assessments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source_document_id: Mapped[int] = mapped_column(
        ForeignKey("cv_documents.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="pending")
    error: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    edits: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, server_default="[]")
    model: Mapped[str | None] = mapped_column(String(60))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
