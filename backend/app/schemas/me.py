from datetime import datetime
from uuid import UUID

from app.schemas.base import Out


class DeviceOut(Out):
    """One sign-in. Its address and full browser text stay on the server."""

    id: UUID
    # None when we can't tell.
    browser: str | None
    system: str | None
    # Two letters, such as EG, estimated from the internet address.
    country: str | None
    last_active: datetime
    # The device this request came from.
    current: bool
