"""a switch and a link that make a job seeker's profile public

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLE = "candidate_profiles"


def upgrade() -> None:
    op.add_column(TABLE, sa.Column("shared", sa.Boolean(), server_default="false", nullable=False))
    op.add_column(TABLE, sa.Column("share_slug", sa.String(32), nullable=True))
    op.add_column(TABLE, sa.Column("share_show", JSONB(none_as_null=True), nullable=True))
    op.add_column(TABLE, sa.Column("share_consent_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(TABLE, sa.Column("share_consent_version", sa.String(10), nullable=True))
    op.create_unique_constraint(op.f("uq_candidate_profiles_share_slug"), TABLE, ["share_slug"])


def downgrade() -> None:
    op.drop_constraint(op.f("uq_candidate_profiles_share_slug"), TABLE)
    for name in (
        "share_consent_version", "share_consent_at", "share_show", "share_slug", "shared",
    ):  # fmt: skip
        op.drop_column(TABLE, name)
