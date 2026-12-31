"""one account per inbox, and nothing typed before the email is confirmed is trusted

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
# accounts_at reads auth.users, Supabase's own list of accounts. Our profiles are not enough:
# someone who confirmed their email and never chose a side has an account and no profile. It
# reads the whole list, because only Supabase can add an index there. Comparing the first letter
# before the rest keeps that quick: about 0.1 s for 100,000 accounts.
SAME_INBOX = r"""
INSERT INTO ot_private.settings (key, value)
VALUES ('email_secret', gen_random_uuid()::text || gen_random_uuid()::text)
ON CONFLICT (key) DO NOTHING;

CREATE FUNCTION ot_private.email_key(email text) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE SET search_path = '' AS $$
DECLARE
  addr text := lower(btrim(email));
  host text := split_part(addr, '@', -1);
  name text := left(addr, -length(host) - 1);
BEGIN
  IF strpos(addr, '@') = 0 THEN
    RETURN nullif(addr, '');
  END IF;
  host := rtrim(host, '.');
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

CREATE FUNCTION ot_private.accounts_at(address text)
RETURNS TABLE (user_id uuid, confirmed_at timestamptz, link_sent_at timestamptz)
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE
  inbox text := ot_private.email_key(address);
  first text := left(ltrim(inbox, '.'), 1);
BEGIN
  RETURN QUERY SELECT u.id, u.email_confirmed_at, u.confirmation_sent_at FROM auth.users u
  WHERE left(ltrim(lower(u.email), ' .'), 1) = first AND ot_private.email_key(u.email) = inbox;
END $$;
"""

# app.cli load-temp-mail fills the table. A name on the list covers the names under it too.
#
# address_problem says why an address can't be used, by a new person (me is null) or by someone
# who wants to change to it.
WHY_NOT = r"""
CREATE TABLE ot_private.temp_mail_domains (domain text PRIMARY KEY);

CREATE FUNCTION ot_private.is_temp_mail(address text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH host AS (
    SELECT string_to_array(substring(ot_private.email_key(address) FROM '@([^@]*)$'), '.') AS parts
  )
  SELECT EXISTS (
    SELECT 1 FROM host CROSS JOIN generate_subscripts(host.parts, 1) AS i
    JOIN ot_private.temp_mail_domains d ON d.domain = array_to_string(host.parts[i:], '.')
  )
$$;

CREATE FUNCTION ot_private.address_problem(address text, me uuid) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF ot_private.is_temp_mail(address) THEN
    RETURN 'We can''t accept temporary email addresses. Use one you''ll keep, so you can always '
      || 'get back into your account.';
  ELSIF EXISTS (
    SELECT 1 FROM ot_private.accounts_at(address) a
    WHERE a.confirmed_at IS NOT NULL AND a.user_id IS DISTINCT FROM me
  ) THEN
    RETURN 'This email is already in use. Adding "+" or dots doesn''t make it a new address.';
  END IF;
  RETURN NULL;
END $$;
"""

# before_user_created is Supabase's "Before User Created" hook. A fault in it lets the person
# through, because the API checks again. A sign-up that was never confirmed only counts while its
# link works (an hour): otherwise typing someone else's address would keep them out for good.
#
# guard_email_change covers the one way to get a new address that the hook doesn't see. Supabase
# passes on the words of an error whose code is "PT" and an HTTP status. It has already emailed
# the new address by then, a link that doesn't work, so the website asks the API first.
#
# forget_typed_password: until the link in the email is opened, anyone may have typed the address
# and chosen the password. If the owner of the inbox then confirmed it, that password would open
# their account ("pre-hijacking"). So it's dropped, and the owner chooses one after confirming.
# For the same reason the side and the agreement to the privacy notice are no longer copied from
# the sign-up: the owner chooses them then, too.
CHECKS = r"""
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
  problem := ot_private.address_problem(who, NULL);
  IF problem IS NULL AND wait_until IS NOT NULL THEN
    -- The website shows this time in the person's own time zone.
    problem := 'This email was used for an Orbit Talent account until recently. '
      || 'You can join with it again from '
      || to_char(wait_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '.';
  ELSIF problem IS NULL AND EXISTS (
    SELECT 1 FROM ot_private.accounts_at(who) a
    WHERE a.confirmed_at IS NULL AND a.link_sent_at > now() - interval '1 hour'
  ) THEN
    problem := 'We already sent a link to this inbox. Open it to finish signing up, or try '
      || 'again in an hour.';
  END IF;
  IF problem IS NULL THEN
    RETURN '{}'::jsonb;
  END IF;
  RETURN jsonb_build_object('error', jsonb_build_object('http_code', 409, 'message', problem));
EXCEPTION WHEN others THEN
  RAISE WARNING USING MESSAGE = 'orbittalent: sign-up check failed: ' || SQLERRM;
  RETURN '{}'::jsonb;
END $$;

CREATE FUNCTION ot_private.guard_email_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  problem text := ot_private.address_problem(NEW.email_change, NEW.id);
BEGIN
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = problem;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION ot_private.forget_typed_password() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.encrypted_password := NULL;
  RETURN NEW;
END $$;

CREATE TRIGGER ot_guard_email_change BEFORE UPDATE OF email_change ON auth.users
FOR EACH ROW WHEN (NEW.email_change <> '' AND NEW.email_change IS DISTINCT FROM OLD.email_change)
EXECUTE FUNCTION ot_private.guard_email_change();

-- Accounts made by us, in the dashboard, were never emailed a link: they keep their password.
CREATE TRIGGER ot_forget_typed_password BEFORE UPDATE OF email_confirmed_at ON auth.users
FOR EACH ROW WHEN (
  OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL
  AND OLD.confirmation_sent_at IS NOT NULL
)
EXECUTE FUNCTION ot_private.forget_typed_password();

DROP TRIGGER IF EXISTS ot_account_type_on_signup ON auth.users;
UPDATE auth.users SET raw_app_meta_data = raw_app_meta_data - 'account_type' - 'cv_consent'
WHERE email_confirmed_at IS NULL AND raw_app_meta_data ->> 'account_type' IS NOT NULL;
"""

GRANTS = """
REVOKE ALL ON FUNCTION ot_private.email_key(text), ot_private.email_fingerprint(text),
  ot_private.accounts_at(text), ot_private.is_temp_mail(text),
  ot_private.address_problem(text, uuid), ot_private.before_user_created(jsonb),
  ot_private.guard_email_change(), ot_private.forget_typed_password() FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN
    GRANT USAGE ON SCHEMA ot_private TO supabase_auth_admin;
    GRANT EXECUTE ON FUNCTION ot_private.before_user_created(jsonb) TO supabase_auth_admin;
  END IF;
END $$;
"""

UNDO = """
DROP TRIGGER IF EXISTS ot_guard_email_change ON auth.users;
DROP TRIGGER IF EXISTS ot_forget_typed_password ON auth.users;
CREATE TRIGGER ot_account_type_on_signup BEFORE INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION ot_private.set_account_type_on_signup();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN
    REVOKE USAGE ON SCHEMA ot_private FROM supabase_auth_admin;
  END IF;
END $$;

DROP FUNCTION ot_private.forget_typed_password();
DROP FUNCTION ot_private.guard_email_change();
DROP FUNCTION ot_private.before_user_created(jsonb);
DROP FUNCTION ot_private.address_problem(text, uuid);
DROP FUNCTION ot_private.is_temp_mail(text);
DROP TABLE ot_private.temp_mail_domains;
DROP FUNCTION ot_private.accounts_at(text);
DROP FUNCTION ot_private.email_fingerprint(text);
DROP FUNCTION ot_private.email_key(text);
DELETE FROM ot_private.settings WHERE key = 'email_secret';
"""


def upgrade() -> None:
    for sql in (SAME_INBOX, WHY_NOT, CHECKS, GRANTS):
        op.execute(sa.text(sql.replace(":", r"\:")))


def downgrade() -> None:
    op.execute(sa.text(UNDO.replace(":", r"\:")))
