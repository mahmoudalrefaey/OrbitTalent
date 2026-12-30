"""a person's name, and a hiring team member's role

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-29
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("profiles", sa.Column("name", sa.String(length=120)))
    op.add_column("profiles", sa.Column("job_title", sa.String(length=120)))


def downgrade() -> None:
    op.drop_column("profiles", "job_title")
    op.drop_column("profiles", "name")
