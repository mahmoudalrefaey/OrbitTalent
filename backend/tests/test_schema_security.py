"""Safety net: no table in the public schema may ever be readable or writable by the
browser-facing Supabase roles. Adding a table without lock_down_table() fails this test."""

import pytest
from sqlalchemy import text

from app.core.db import get_engine

pytestmark = pytest.mark.usefixtures("migrated_db")


def test_every_public_table_is_locked_down():
    with get_engine().connect() as conn:
        rows = conn.execute(
            text(
                """
                SELECT c.relname,
                       c.relrowsecurity AS rls,
                       has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE') AS anon,
                       has_table_privilege('authenticated', c.oid,
                                           'SELECT,INSERT,UPDATE,DELETE') AS authed
                FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
                """
            )
        ).all()
    assert rows, "no tables found; did migrations run?"
    exposed = [r.relname for r in rows if not r.rls or r.anon or r.authed]
    assert exposed == []
