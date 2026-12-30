"""when a job seeker finished step 2 of joining, saw the welcome and hid the guide

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DATES = ("about_done_at", "welcomed_at", "guide_hidden_at")
# Job seekers whose profile already has every required answer aren't asked again.
MARK_DONE = """
UPDATE profiles SET about_done_at = now(), welcomed_at = now()
FROM candidate_profiles c
WHERE c.user_id = profiles.user_id AND profiles.account_type = 'candidate'
  AND trim(coalesce(c.personal->>'birth', '')) <> ''
  AND trim(coalesce(c.personal->>'gender', '')) <> ''
  AND trim(coalesce(c.personal->>'nationality', '')) <> ''
  AND trim(coalesce(c.about->>'country', '')) <> ''
  AND trim(coalesce(c.about->>'city', '')) <> ''
  AND trim(coalesce(c.about->>'phone', '')) <> ''
"""


def upgrade() -> None:
    for name in DATES:
        op.add_column("profiles", sa.Column(name, sa.DateTime(timezone=True)))
    op.execute(MARK_DONE)


def downgrade() -> None:
    for name in reversed(DATES):
        op.drop_column("profiles", name)
