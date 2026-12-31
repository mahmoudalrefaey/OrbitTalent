"""what a CV made from the profile was made with

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-31
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0017"
down_revision: str | None = "0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("cv_documents", sa.Column("made", JSONB))


def downgrade() -> None:
    op.drop_column("cv_documents", "made")
