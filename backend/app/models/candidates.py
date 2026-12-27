from datetime import datetime
from uuid import UUID

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Computed,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, Timestamped
from app.models.jobs import EMBEDDING_DIMS

CANDIDATE_STAGES = (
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
    "hired",
    "rejected",
    "withdrawn",
)
SCORE_STATUSES = ("pending", "processing", "scored", "failed", "filtered_out")


def _in(col: str, values: tuple[str, ...]) -> str:
    return f"{col} in ({', '.join(repr(v) for v in values)})"


class CVDocument(Timestamped, Base):
    """An uploaded CV file and its extracted text. Owned by exactly one HR workspace or one
    candidate user (the CV coach) - never both, enforced by a CHECK constraint."""

    __tablename__ = "cv_documents"
    __table_args__ = (
        CheckConstraint("(workspace_id IS NULL) <> (user_id IS NULL)", name="one_owner"),
        CheckConstraint("kind in ('pdf', 'docx')", name="kind"),
        CheckConstraint("parse_status in ('pending', 'parsed', 'failed')", name="parse_status"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    workspace_id: Mapped[int | None] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[UUID | None] = mapped_column(index=True)
    storage_path: Mapped[str] = mapped_column(String(300), nullable=False, unique=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    kind: Mapped[str] = mapped_column(String(8), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    text: Mapped[str | None] = mapped_column(Text)
    text_source: Mapped[str | None] = mapped_column(String(16))  # extracted | ai_read
    parse_error: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    page_count: Mapped[int | None] = mapped_column(Integer)
    parse_status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="pending")


class CVChunk(Base):
    """A section-aware slice of CV text, searchable by meaning (vector) and by words (FTS)."""

    __tablename__ = "cv_chunks"
    __table_args__ = (
        Index("ix_cv_chunks_tsv", "tsv", postgresql_using="gin"),
        CheckConstraint("(workspace_id IS NULL) <> (user_id IS NULL)", name="one_owner"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    document_id: Mapped[int] = mapped_column(
        ForeignKey("cv_documents.id", ondelete="CASCADE"), nullable=False, index=True
    )
    workspace_id: Mapped[int | None] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[UUID | None] = mapped_column(index=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    section: Mapped[str] = mapped_column(String(40), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    tsv: Mapped[str] = mapped_column(
        TSVECTOR, Computed("to_tsvector('english', text)", persisted=True)
    )
    embedding: Mapped[list[float] | None] = mapped_column(Vector(EMBEDDING_DIMS))
    embedding_model: Mapped[str | None] = mapped_column(String(60))


class Candidate(Timestamped, Base):
    """A CV submitted to one HR job."""

    __tablename__ = "candidates"
    __table_args__ = (
        CheckConstraint(_in("stage", CANDIDATE_STAGES), name="stage"),
        CheckConstraint(_in("score_status", SCORE_STATUSES), name="score_status"),
        UniqueConstraint("job_id", "document_sha256", name="uq_candidates_job_sha"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    workspace_id: Mapped[int] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    job_id: Mapped[int] = mapped_column(
        ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # One upload = one document = one candidate. Deleting the document deletes the candidate.
    document_id: Mapped[int] = mapped_column(
        ForeignKey("cv_documents.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    # Same file twice in one job is a duplicate application.
    document_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    stage: Mapped[str] = mapped_column(String(24), nullable=False, server_default="new")
    rejection_reason: Mapped[str | None] = mapped_column(String(40))
    score_status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="pending")
    # Which pipeline step finished last (parsed, scored, ...); internal progress marker.
    pipeline_step: Mapped[str] = mapped_column(String(16), nullable=False, server_default="queued")
    error: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    applied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
