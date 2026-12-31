"""one account per inbox, checked before Supabase creates a user and emails them

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-31
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# email_key decides, for the database and the API, which addresses are the same inbox. Text
# after "+" is ignored everywhere. Only Gmail ignores dots. Apple's three domains belong to one
# account (support.apple.com/118230). Proton's don't always, so they count as different.
#
# before_user_created is Supabase's "Before User Created" hook. It looks at people who have a
# profile, not at sign-ups that were never confirmed: otherwise typing someone else's address
# would keep them out. A fault in it lets the person through, because the API checks again.
FUNCTIONS = r"""
INSERT INTO ot_private.settings (key, value)
VALUES ('email_secret', gen_random_uuid()::text || gen_random_uuid()::text)
ON CONFLICT (key) DO NOTHING;

CREATE FUNCTION ot_private.email_key(email text) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE SET search_path = '' AS $$
DECLARE
  addr text := lower(btrim(email));
  name text := regexp_replace(addr, '@[^@]*$', '');
  host text := rtrim(substring(addr FROM '@([^@]*)$'), '.');
BEGIN
  IF host IS NULL THEN
    RETURN nullif(addr, '');
  END IF;
  host := CASE host
    WHEN 'googlemail.com' THEN 'gmail.com'
    WHEN 'me.com' THEN 'icloud.com'
    WHEN 'mac.com' THEN 'icloud.com'
    ELSE host
  END;
  name := coalesce(nullif(split_part(name, '+', 1), ''), name);
  IF host = 'gmail.com' THEN
    name := coalesce(nullif(replace(name, '.', ''), ''), name);
  END IF;
  RETURN name || '@' || host;
END $$;

CREATE FUNCTION ot_private.email_fingerprint(email text) RETURNS text
LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
  SELECT encode(sha256(convert_to(s.value || ':' || ot_private.email_key(email), 'UTF8')), 'hex')
  FROM ot_private.settings s WHERE s.key = 'email_secret'
$$;

CREATE FUNCTION ot_private.before_user_created(event jsonb) RETURNS jsonb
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
  IF EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE ot_private.email_key(p.email) = ot_private.email_key(who)
  ) THEN
    problem := 'This email is already in use. Adding "+" or dots doesn''t make it a new '
      || 'address. Sign in with the address you joined with.';
  ELSIF wait_until IS NOT NULL THEN
    -- The website shows this time in the person's own time zone.
    problem := 'This email was used for an Orbit Talent account until recently. '
      || 'You can join with it again from '
      || to_char(wait_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '.';
  ELSE
    RETURN '{}'::jsonb;
  END IF;
  RETURN jsonb_build_object('error', jsonb_build_object('http_code', 409, 'message', problem));
EXCEPTION WHEN others THEN
  RAISE WARNING USING MESSAGE = 'orbittalent: sign-up check failed: ' || SQLERRM;
  RETURN '{}'::jsonb;
END $$;

REVOKE ALL ON FUNCTION ot_private.email_key(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ot_private.email_fingerprint(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ot_private.before_user_created(jsonb) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN
    GRANT USAGE ON SCHEMA ot_private TO supabase_auth_admin;
    GRANT EXECUTE ON FUNCTION ot_private.before_user_created(jsonb) TO supabase_auth_admin;
  END IF;
END $$;

CREATE INDEX ix_profiles_email_key ON public.profiles (ot_private.email_key(email));
"""

UNDO = """
DROP INDEX IF EXISTS public.ix_profiles_email_key;
DROP FUNCTION IF EXISTS ot_private.before_user_created(jsonb);
DROP FUNCTION IF EXISTS ot_private.email_fingerprint(text);
DROP FUNCTION IF EXISTS ot_private.email_key(text);
DELETE FROM ot_private.settings WHERE key = 'email_secret';
"""


def upgrade() -> None:
    op.execute(sa.text(FUNCTIONS.replace(":", r"\:")))


def downgrade() -> None:
    op.execute(sa.text(UNDO))
