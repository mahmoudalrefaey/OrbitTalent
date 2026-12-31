"""better words for a CV, and who agreed that the AI may see their website's address

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-31
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

from migrations.helpers import lock_down_table

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("profiles", sa.Column("websites_agreed_at", sa.DateTime(timezone=True)))
    op.create_table(
        "cv_wordings",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="ready", nullable=False),
        sa.Column("error", sa.Text(), server_default="", nullable=False),
        sa.Column("parts", JSONB(), server_default="{}", nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "status in ('pending', 'processing', 'ready', 'failed')",
            name=op.f("ck_cv_wordings_status"),
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_cv_wordings")),
    )
    lock_down_table("cv_wordings")


def downgrade() -> None:
    op.drop_table("cv_wordings")
    op.drop_column("profiles", "websites_agreed_at")
