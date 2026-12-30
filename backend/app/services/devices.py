"""The devices someone is signed in on. Supabase Auth keeps one row in auth.sessions for each
sign-in, with the browser and address it last came from; we read that and copy nothing.

Every query here is limited to one person's own rows. It also needs the session the request
came with to still be there: a signed-out device's token works for up to an hour, and it must
not be able to sign the person's other devices out.
"""

import re
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.errors import not_found, unauthorized
from app.core.security import Principal
from app.schemas.me import DeviceOut
from app.services import places

# The first that matches wins: Edge, Opera and Samsung's browser also say "Chrome", and
# everything on an iPhone also says "Safari".
BROWSERS = (
    (r"Edg(e|A|iOS)?/", "Edge"),
    (r"OPR/|OPT/|Opera", "Opera"),
    (r"SamsungBrowser/", "Samsung Internet"),
    (r"Firefox/|FxiOS/", "Firefox"),
    (r"Chrome/|CriOS/", "Chrome"),
    (r"Version/.*Safari/", "Safari"),
)
SYSTEMS = (
    (r"iPad", "iPad"),
    (r"iPhone", "iPhone"),
    (r"Android", "Android"),
    (r"Windows", "Windows"),
    (r"CrOS", "ChromeOS"),
    (r"Macintosh|Mac OS X", "Mac"),
    (r"Linux", "Linux"),
)

_LIST = text(
    """
    SELECT id, user_agent, host(ip) AS address,
           coalesce(refreshed_at AT TIME ZONE 'UTC', updated_at, created_at) AS last_active
    FROM auth.sessions
    WHERE user_id = :user_id AND (not_after IS NULL OR not_after > now())
    ORDER BY last_active DESC NULLS LAST, id
    """
)
_END = text("DELETE FROM auth.sessions WHERE id = :id AND user_id = :user_id RETURNING id")


def describe(user_agent: str | None) -> tuple[str | None, str | None]:
    """The browser and system a browser says it is. None for what we can't tell."""

    def first(options: tuple[tuple[str, str], ...]) -> str | None:
        return next((name for pattern, name in options if re.search(pattern, agent)), None)

    agent = user_agent or ""
    return first(BROWSERS), first(SYSTEMS)


def signed_in(db: Session, principal: Principal) -> list[DeviceOut]:
    """This device first, then the most recently active."""
    rows = db.execute(_LIST, {"user_id": principal.user_id}).all()
    if principal.session_id not in {row.id for row in rows}:
        raise unauthorized("You were signed out on this device. Sign in again.")
    where = places.get_places()
    devices = []
    for row in rows:
        browser, system = describe(row.user_agent)
        devices.append(
            DeviceOut(
                id=row.id,
                browser=browser,
                system=system,
                country=where.country(row.address),
                last_active=row.last_active,
                current=row.id == principal.session_id,
            )
        )
    return sorted(devices, key=lambda d: not d.current)


def sign_out(db: Session, principal: Principal, device_id: UUID) -> None:
    signed_in(db, principal)
    gone = db.execute(_END, {"id": device_id, "user_id": principal.user_id}).first()
    if gone is None:
        raise not_found("That device is already signed out.")
