from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, Timestamped


class Workspace(Timestamped, Base):
    """An HR company. Every HR table is scoped by workspace_id."""

    __tablename__ = "workspaces"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)


class Membership(Timestamped, Base):
    __tablename__ = "memberships"
    __table_args__ = (
        UniqueConstraint("workspace_id", "user_id"),
        CheckConstraint("role in ('admin', 'member')", name="role"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    workspace_id: Mapped[int] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # Supabase auth user id. No FK into the auth schema, so the schema stays portable.
    user_id: Mapped[UUID] = mapped_column(nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(16), nullable=False)


class Profile(Timestamped, Base):
    """One row per signed-in user. account_type mirrors the signed JWT claim."""

    __tablename__ = "profiles"
    __table_args__ = (CheckConstraint("account_type in ('hr', 'candidate')", name="account_type"),)

    user_id: Mapped[UUID] = mapped_column(primary_key=True)
    account_type: Mapped[str] = mapped_column(String(16), nullable=False)
    email: Mapped[str | None] = mapped_column(String(320))
    # Kept here, not in the sign-in, because Google may write its own name there again. Empty
    # until their first visit; a hiring team's own role is "" once they clear it.
    name: Mapped[str | None] = mapped_column(String(120))
    job_title: Mapped[str | None] = mapped_column(String(120))
    default_workspace_id: Mapped[int | None] = mapped_column(
        ForeignKey("workspaces.id", ondelete="SET NULL")
    )
    # When a job seeker agreed to how their CV is used, and which wording they agreed to (its
    # date). Empty for hiring teams and for accounts made before the tick box existed.
    cv_consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cv_consent_version: Mapped[str | None] = mapped_column(String(10))
    # When they agreed that the AI may see the address of their own website. Empty: hidden.
    websites_agreed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # For job seekers: when they finished step 2 of joining, saw the welcome and hid the guide.
    # Kept here and not in their profile, so clearing the profile doesn't start it all again.
    about_done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    welcomed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    guide_hidden_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class DeletedAccount(Base):
    """Someone who deleted their account, or an address someone changed away from. Neither can
    open a new account until `until`, so leaving never resets the free limits. Holds a keyed
    hash of the inbox or user id, never the values themselves, and the worker removes it once
    the wait is over."""

    __tablename__ = "deleted_accounts"

    fingerprint: Mapped[str] = mapped_column(String(64), primary_key=True)
    until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
