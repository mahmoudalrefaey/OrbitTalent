"""when a job seeker agreed to how their CV is used

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-29
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# On Supabase only (skipped where there is no auth schema). As in 0001, the choices made at
# email sign-up are copied once from user_metadata (which the user can edit) into
# app_metadata (which only the server can). The agreement also gets the database's own time.
SIGNUP_FUNCTION = """
DO $$
BEGIN
  IF to_regclass('auth.users') IS NULL THEN
    RETURN;
  END IF;
  CREATE OR REPLACE FUNCTION ot_private.set_account_type_on_signup()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
  BEGIN
    IF NEW.raw_user_meta_data ->> 'account_type' IN ('hr', 'candidate')
       AND coalesce(NEW.raw_app_meta_data ->> 'account_type', '') = '' THEN
      NEW.raw_app_meta_data := coalesce(NEW.raw_app_meta_data, '{{}}'::jsonb)
        || jsonb_build_object('account_type', NEW.raw_user_meta_data ->> 'account_type');
      {consent}
    END IF;
    RETURN NEW;
  END
  $fn$;
  REVOKE ALL ON FUNCTION ot_private.set_account_type_on_signup() FROM PUBLIC;
END $$;
"""
CONSENT = r"""IF NEW.raw_user_meta_data ->> 'account_type' = 'candidate'
         AND NEW.raw_user_meta_data ->> 'cv_consent' ~ '^\d{4}-\d{2}-\d{2}$' THEN
        NEW.raw_app_meta_data := NEW.raw_app_meta_data || jsonb_build_object(
          'cv_consent',
          jsonb_build_object('version', NEW.raw_user_meta_data ->> 'cv_consent', 'at', now())
        );
      END IF;"""


def upgrade() -> None:
    op.add_column("profiles", sa.Column("cv_consent_at", sa.DateTime(timezone=True)))
    op.add_column("profiles", sa.Column("cv_consent_version", sa.String(length=10)))
    op.execute(sa.text(SIGNUP_FUNCTION.format(consent=CONSENT).replace(":", r"\:")))


def downgrade() -> None:
    op.execute(sa.text(SIGNUP_FUNCTION.format(consent="").replace(":", r"\:")))
    op.drop_column("profiles", "cv_consent_version")
    op.drop_column("profiles", "cv_consent_at")
