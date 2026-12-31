"""an email that's taken gets one plain sentence

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-31
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0019"
down_revision: str | None = "0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# The same check as in 0014, with other words. Who may run it doesn't change.
CHECK = r"""
CREATE OR REPLACE FUNCTION ot_private.address_problem(address text, me uuid) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF ot_private.is_temp_mail(address) THEN
    RETURN 'We can''t accept temporary email addresses. Use one you''ll keep, so you can always '
      || 'get back into your account.';
  ELSIF EXISTS (
    SELECT 1 FROM ot_private.accounts_at(address) a
    WHERE a.confirmed_at IS NOT NULL AND a.user_id IS DISTINCT FROM me
  ) THEN
    RETURN '@IN_USE@';
  END IF;
  RETURN NULL;
END $$;
"""


def _check(in_use: str) -> None:
    op.execute(sa.text(CHECK.replace("@IN_USE@", in_use).replace(":", r"\:")))


def upgrade() -> None:
    _check("This email is already in use.")


def downgrade() -> None:
    _check("This email is already in use. Adding \"+\" or dots doesn''t make it a new address.")
