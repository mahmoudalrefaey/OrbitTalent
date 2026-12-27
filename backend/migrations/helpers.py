"""Shared migration helpers."""

import re

from alembic import op

# Supabase exposes the public schema to browsers through these roles. Our data is only ever
# read and written by the API, so they get no access at all (RLS with no policies + REVOKE).
PUBLIC_ROLES = ("anon", "authenticated")


def lock_down_table(table: str) -> None:
    # Table names come from migration code, never from user input; validate anyway.
    if not re.fullmatch(r"[a-z_][a-z0-9_]*", table):
        raise ValueError(f"unexpected table name: {table!r}")
    roles = ", ".join(f"'{r}'" for r in PUBLIC_ROLES)
    op.execute(f'ALTER TABLE public."{table}" ENABLE ROW LEVEL SECURITY')
    revoke = f"""
        DO $$
        DECLARE r text;
        BEGIN
          FOREACH r IN ARRAY ARRAY[{roles}]::text[] LOOP
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
              EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', '{table}', r);
            END IF;
          END LOOP;
        END $$;
    """  # noqa: S608 - identifier validated above and quoted with %I
    op.execute(revoke)
