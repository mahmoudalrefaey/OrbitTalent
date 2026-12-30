"""Messages from the Help page, emailed to us and to nobody else. They aren't saved.

Live, they go through Brevo's web address: our host blocks ordinary mail connections. On a
developer's computer they go to Supabase's local test mailbox (http://127.0.0.1:54324).
"""

from functools import lru_cache
from typing import Any, Protocol

import httpx

from app.core.config import Settings, get_settings

INBOX = "hello@orbit-talent.com"
SENDER = {"name": "Orbit Talent Help", "email": INBOX}
BREVO_URL = "https://api.brevo.com/v3/smtp/email"
CHECK = "mail_check"


class MailUnavailable(Exception):
    """Not sent. Never carries what the person typed: it ends up in the logs."""


class Mailer(Protocol):
    def send(self, reply_to: str, subject: str, text: str) -> None: ...

    def check(self) -> None:
        """Raises MailUnavailable if a message couldn't be sent now. Sends nothing."""


def _post(http: httpx.Client, url: str, body: dict[str, Any], headers: dict[str, str]) -> None:
    try:
        res = http.post(url, json=body, headers=headers, timeout=10)
    except httpx.HTTPError as exc:
        raise MailUnavailable(type(exc).__name__) from None
    if not res.is_success:
        raise MailUnavailable(f"the mail service answered {res.status_code}")


class Brevo:
    def __init__(self, api_key: str, http: httpx.Client) -> None:
        self._key, self._http = api_key, http

    def send(self, reply_to: str, subject: str, text: str) -> None:
        body = {
            "sender": SENDER,
            "to": [{"email": INBOX}],
            "replyTo": {"email": reply_to},
            "subject": subject,
            "textContent": text,
        }
        _post(self._http, BREVO_URL, body, {"api-key": self._key})

    def check(self) -> None:
        """The same call as a real message, in Brevo's test mode. Run every week, because Brevo
        ends a key that nobody has used for 90 days."""
        body = {
            "sender": SENDER,
            "to": [{"email": INBOX}],
            "subject": "Check",
            "textContent": "Check",
            "headers": {"X-Sib-Sandbox": "drop"},
        }
        _post(self._http, BREVO_URL, body, {"api-key": self._key})


class Mailpit:
    def __init__(self, base_url: str, http: httpx.Client) -> None:
        self._url, self._http = f"{base_url.rstrip('/')}/api/v1/send", http

    def send(self, reply_to: str, subject: str, text: str) -> None:
        body = {
            "From": {"Name": SENDER["name"], "Email": SENDER["email"]},
            "To": [{"Email": INBOX}],
            "ReplyTo": [{"Email": reply_to}],
            "Subject": subject,
            "Text": text,
        }
        _post(self._http, self._url, body, {})

    def check(self) -> None:
        pass


class NotSetUp:
    def send(self, reply_to: str, subject: str, text: str) -> None:
        raise MailUnavailable("BREVO_API_KEY is not set")

    def check(self) -> None:
        raise MailUnavailable("BREVO_API_KEY is not set")


def choose(settings: Settings) -> Mailer:
    key = settings.brevo_api_key.get_secret_value()
    if key:
        return Brevo(key, httpx.Client())
    if settings.is_production:
        return NotSetUp()
    return Mailpit(settings.mailpit_url, httpx.Client())


@lru_cache
def get_mailer() -> Mailer:
    return choose(get_settings())
