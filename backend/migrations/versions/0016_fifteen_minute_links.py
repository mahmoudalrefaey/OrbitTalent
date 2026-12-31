"""an unopened sign-up link holds its inbox for 15 minutes, as long as the link works

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-31
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# The same check as in 0015, with another time. Who may run it doesn't change.
CHECK = r"""
CREATE OR REPLACE FUNCTION ot_private.before_user_created(event jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  who text := nullif(btrim(event -> 'user' ->> 'email'), '');
  wait_until timestamptz;
  problem text;
BEGIN
  IF who IS NULL THEN
    RETURN '{}'::jsonb;
  END IF;
  SELECT max(d.until) INTO wait_until FROM public.deleted_accounts d
  WHERE d.fingerprint = ot_private.email_fingerprint(who) AND d.until > now();
  problem := ot_private.address_problem(who, NULL);
  IF problem IS NULL AND wait_until IS NOT NULL THEN
    -- The website shows this time in the person's own time zone.
    problem := 'This email was used for an Orbit Talent account until recently. '
      || 'You can join with it again from '
      || to_char(wait_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '.';
  ELSIF problem IS NULL AND EXISTS (
    SELECT 1 FROM ot_private.accounts_at(who) a
    WHERE a.confirmed_at IS NULL AND a.link_sent_at > now() - interval '@TIME@'
  ) THEN
    problem := 'We already sent a link to this inbox. Open it to finish signing up, or try '
      || 'again in @AGAIN@.';
  END IF;
  IF problem IS NULL THEN
    RETURN '{}'::jsonb;
  END IF;
  RETURN jsonb_build_object('error', jsonb_build_object('http_code', 409, 'message', problem));
EXCEPTION WHEN others THEN
  RAISE WARNING USING MESSAGE = 'orbittalent: sign-up check failed: ' || SQLERRM;
  RETURN '{}'::jsonb;
END $$;
"""


def _check(time: str, again: str) -> None:
    sql = CHECK.replace("@TIME@", time).replace("@AGAIN@", again)
    op.execute(sa.text(sql.replace(":", r"\:")))


def upgrade() -> None:
    _check("15 minutes", "15 minutes")


def downgrade() -> None:
    _check("5 minutes", "5 minutes")
