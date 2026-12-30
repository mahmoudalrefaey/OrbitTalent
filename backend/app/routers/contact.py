"""The contact form on the Help page, signed in or not. Messages are emailed to us and never
saved, and nothing the person typed is logged. We don't send them a copy: anyone could type
someone else's address and use us to email them."""

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import AfterValidator, BaseModel, Field, StringConstraints

from app.core.security import Principal, tidy
from app.services import quotas
from app.services.mail import Mailer, MailUnavailable, get_mailer
from app.tenancy import get_principal

log = logging.getLogger(__name__)

router = APIRouter(tags=["contact"])

# One plain address: nothing that could add a second recipient or a header.
EMAIL = r"^[^\s@,;:<>()\[\]\\\"]+@[^\s@,;:<>()\[\]\\\"]+\.[^\s@,;:<>()\[\]\\\".]+$"
SIDES = {"hr": "Hiring team", "candidate": "Job seeker", None: "Hasn't chosen a side yet"}


class ContactIn(BaseModel):
    email: Annotated[str, StringConstraints(strip_whitespace=True, max_length=254, pattern=EMAIL)]
    subject: Annotated[
        str, AfterValidator(tidy), Field(max_length=150), StringConstraints(min_length=1)
    ]
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]
    # Hidden on the page, so only a robot fills it in.
    website: Annotated[str, Field(max_length=0)] = ""


Mail = Annotated[Mailer, Depends(get_mailer)]


def _send(mailer: Mailer, limits: list[quotas.Limit], body: ContactIn, account: str) -> Response:
    text = f"From: {body.email}\nAccount: {account}\n\n{body.message}\n"
    quotas.consume(limits)
    try:
        mailer.send(body.email, f"[Help] {body.subject}", text)
    except MailUnavailable as exc:
        quotas.refund(limits)
        log.warning("contact message not sent: %s", exc)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="We couldn't send your message right now. Please try again in a few minutes.",
        ) from exc
    except BaseException:
        quotas.refund(limits)
        raise
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/contact", status_code=status.HTTP_204_NO_CONTENT)
def contact(body: ContactIn, mailer: Mail) -> Response:
    account = "Not signed in. We haven't checked that the address is theirs."
    return _send(mailer, [quotas.contact_signed_out_limit()], body, account)


@router.post("/me/contact", status_code=status.HTTP_204_NO_CONTENT)
def contact_signed_in(
    body: ContactIn, principal: Annotated[Principal, Depends(get_principal)], mailer: Mail
) -> Response:
    account = f"{principal.email} ({SIDES[principal.account_type]})"
    return _send(mailer, quotas.contact_limits(str(principal.user_id)), body, account)
