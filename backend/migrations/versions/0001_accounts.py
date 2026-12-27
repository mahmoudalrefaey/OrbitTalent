"""accounts: workspaces, memberships, profiles; signup trigger for account type

Revision ID: 0001
Revises:
Create Date: 2026-12-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from migrations.helpers import lock_down_table

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ("workspaces", "memberships", "profiles")


def upgrade() -> None:
    op.create_table(
        "workspaces",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id", name="pk_workspaces"),
    )
    op.create_table(
        "memberships",
        sa.Column("id", sa.BigInteger(), sa.Identity(), nullable=False),
        sa.Column("workspace_id", sa.BigInteger(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id", name="pk_memberships"),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspaces.id"],
            name="fk_memberships_workspace_id_workspaces",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint("workspace_id", "user_id", name="uq_memberships_workspace_id"),
        sa.CheckConstraint("role in ('admin', 'member')", name="ck_memberships_role"),
    )
    op.create_index("ix_memberships_workspace_id", "memberships", ["workspace_id"])
    op.create_index("ix_memberships_user_id", "memberships", ["user_id"])
    op.create_table(
        "profiles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("account_type", sa.String(16), nullable=False),
        sa.Column("email", sa.String(320), nullable=True),
        sa.Column("default_workspace_id", sa.BigInteger(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("user_id", name="pk_profiles"),
        sa.ForeignKeyConstraint(
            ["default_workspace_id"],
            ["workspaces.id"],
            name="fk_profiles_default_workspace_id_workspaces",
            ondelete="SET NULL",
        ),
        sa.CheckConstraint("account_type in ('hr', 'candidate')", name="ck_profiles_account_type"),
    )
    for table in (*TABLES, "alembic_version"):
        lock_down_table(table)

    # Supabase grants anon/authenticated access to new objects in public by default. Revoke
    # that for objects created by this role, so a table can never be exposed by accident.
    # (Deliberately not restored on downgrade: locked is the safe default.)
    op.execute(
        """
        DO $$
        DECLARE r text; obj text;
        BEGIN
          FOREACH r IN ARRAY ARRAY['anon', 'authenticated']::text[] LOOP
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
              FOREACH obj IN ARRAY ARRAY['TABLES', 'SEQUENCES', 'FUNCTIONS']::text[] LOOP
                EXECUTE format(
                  'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON %s FROM %I', obj, r
                );
              END LOOP;
            END IF;
          END LOOP;
        END $$;
        """
    )

    # On Supabase only (skipped where there is no auth schema, e.g. the plain test database):
    # copy the "I'm hiring / I'm job hunting" choice made at signup from user_metadata (which
    # the user can edit) into app_metadata (which only the server can edit). The access token
    # carries app_metadata, so the API trusts the signed claim.
    op.execute(
        """
        DO $$
        BEGIN
          IF to_regclass('auth.users') IS NULL THEN
            RETURN;
          END IF;
          CREATE SCHEMA IF NOT EXISTS ot_private;
          REVOKE ALL ON SCHEMA ot_private FROM PUBLIC;
          CREATE OR REPLACE FUNCTION ot_private.set_account_type_on_signup()
          RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
          BEGIN
            IF NEW.raw_user_meta_data ->> 'account_type' IN ('hr', 'candidate')
               AND coalesce(NEW.raw_app_meta_data ->> 'account_type', '') = '' THEN
              NEW.raw_app_meta_data := coalesce(NEW.raw_app_meta_data, '{}'::jsonb)
                || jsonb_build_object('account_type', NEW.raw_user_meta_data ->> 'account_type');
            END IF;
            RETURN NEW;
          END
          $fn$;
          REVOKE ALL ON FUNCTION ot_private.set_account_type_on_signup() FROM PUBLIC;
          DROP TRIGGER IF EXISTS ot_account_type_on_signup ON auth.users;
          CREATE TRIGGER ot_account_type_on_signup
            BEFORE INSERT ON auth.users
            FOR EACH ROW EXECUTE FUNCTION ot_private.set_account_type_on_signup();
        END $$;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
          IF to_regclass('auth.users') IS NOT NULL THEN
            DROP TRIGGER IF EXISTS ot_account_type_on_signup ON auth.users;
          END IF;
          DROP FUNCTION IF EXISTS ot_private.set_account_type_on_signup();
          DROP SCHEMA IF EXISTS ot_private;
        END $$;
        """
    )
    op.drop_table("profiles")
    op.drop_table("memberships")
    op.drop_table("workspaces")
