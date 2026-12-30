"""a job seeker's private profile, and suggestions read from their CV

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

from migrations.helpers import lock_down_table

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json(name: str, empty: str) -> sa.Column:
    return sa.Column(name, JSONB(), server_default=empty, nullable=False)


def _time(name: str) -> sa.Column:
    return sa.Column(
        name, sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
    )


def upgrade() -> None:
    op.create_table(
        "candidate_profiles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        _json("about", "{}"),
        _json("work", "[]"),
        _json("education", "[]"),
        _json("skills", "{}"),
        _json("projects", "[]"),
        _json("wishes", "{}"),
        _time("updated_at"),
        _time("created_at"),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_candidate_profiles")),
    )
    lock_down_table("candidate_profiles")
    op.create_table(
        "profile_fills",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("document_id", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="pending", nullable=False),
        sa.Column("error", sa.Text(), server_default="", nullable=False),
        sa.Column("suggested", JSONB(), nullable=True),
        _time("created_at"),
        sa.CheckConstraint(
            "status in ('pending', 'processing', 'ready', 'failed')",
            name=op.f("ck_profile_fills_status"),
        ),
        sa.ForeignKeyConstraint(
            ["document_id"],
            ["cv_documents.id"],
            name=op.f("fk_profile_fills_document_id_cv_documents"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_profile_fills")),
    )
    op.create_index(op.f("ix_profile_fills_document_id"), "profile_fills", ["document_id"])
    lock_down_table("profile_fills")


def downgrade() -> None:
    op.drop_table("profile_fills")
    op.drop_table("candidate_profiles")
