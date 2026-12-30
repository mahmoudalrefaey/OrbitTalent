"""personal details, achievements and a photo in the job seeker's profile

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "candidate_profiles", sa.Column("personal", JSONB(), server_default="{}", nullable=False)
    )
    op.add_column(
        "candidate_profiles",
        sa.Column("achievements", JSONB(), server_default="[]", nullable=False),
    )
    op.add_column("candidate_profiles", sa.Column("photo_path", sa.Text(), nullable=True))
    # Salaries are a month from now on.
    op.execute(
        """
        UPDATE candidate_profiles
        SET wishes = jsonb_set(
            wishes, '{salary}', to_jsonb(round((wishes->>'salary')::numeric / 12)::bigint)
        )
        WHERE wishes->>'per' = 'year' AND wishes->>'salary' IS NOT NULL
        """
    )
    op.execute("UPDATE candidate_profiles SET wishes = wishes - 'per'")


def downgrade() -> None:
    op.drop_column("candidate_profiles", "photo_path")
    op.drop_column("candidate_profiles", "achievements")
    op.drop_column("candidate_profiles", "personal")
