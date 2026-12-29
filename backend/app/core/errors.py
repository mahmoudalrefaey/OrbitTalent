"""HTTP errors with one consistent JSON shape: {"detail": "<message>"}."""

from datetime import datetime

from fastapi import HTTPException, status

# When someone who deleted their account can join again (ISO 8601).
REJOIN_HEADER = "X-Rejoin-From"


def unauthorized(message: str = "Not signed in") -> HTTPException:
    return HTTPException(
        status.HTTP_401_UNAUTHORIZED, detail=message, headers={"WWW-Authenticate": "Bearer"}
    )


def forbidden(message: str = "Not allowed") -> HTTPException:
    return HTTPException(status.HTTP_403_FORBIDDEN, detail=message)


def not_found(message: str = "Not found") -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, detail=message)


def conflict(message: str) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, detail=message)


def account_deleted(rejoin_from: datetime) -> HTTPException:
    return HTTPException(
        status.HTTP_410_GONE,
        detail="This account was deleted. You can join again with the same email after 7 days.",
        headers={REJOIN_HEADER: rejoin_from.isoformat()},
    )
