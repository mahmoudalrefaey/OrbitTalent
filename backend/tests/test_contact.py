"""The contact form on the Help page: who it reaches, what it refuses, and what it never does."""

import json
import logging
import uuid

import httpx
import pytest
from sqlalchemy import text

from app.cli import MAIL_CHECK_SQL
from app.core.config import Settings
from app.core.db import get_sessionmaker
from app.services import mail, worker
from app.services.worker_deps import WorkerDeps
from tests.conftest import auth, make_token

pytestmark = pytest.mark.usefixtures("db_clean")

GOOD = {
    "email": "omar.test@example.com",
    "subject": "A question about my CV",
    "message": "Hello,\n\nHow long does a check take?",
}


def send(client, headers=None, **changes):
    path = "/api/me/contact" if headers else "/api/contact"
    return client.post(path, json=GOOD | changes, headers=headers or {})


def test_a_message_reaches_us_and_reply_answers_the_person(client, mailer):
    assert send(client).status_code == 204
    [sent] = mailer.sent
    assert sent["reply_to"] == "omar.test@example.com"
    assert sent["subject"] == "[Help] A question about my CV"
    assert GOOD["message"] in sent["text"]
    assert "Not signed in" in sent["text"]


def test_a_signed_in_message_names_the_account(client, mailer):
    me = auth(make_token(account_type="hr", email="sara@example.com"))
    assert send(client, me).status_code == 204
    text = mailer.sent[0]["text"]
    assert "sara@example.com" in text
    assert "Hiring team" in text
    assert mailer.sent[0]["reply_to"] == "omar.test@example.com"


def test_the_signed_in_address_needs_a_sign_in(client, mailer):
    assert client.post("/api/me/contact", json=GOOD).status_code == 401
    assert mailer.sent == []


@pytest.mark.parametrize(
    "changes",
    [
        {"email": ""},
        {"email": "omar"},
        {"email": "omar@example"},
        {"email": "a@example.com, b@example.com"},
        {"email": "a@example.com\nBcc: b@example.com"},
        {"email": "a b@example.com"},
        {"email": "<a@example.com>"},
        {"email": "x" * 250 + "@example.com"},
        {"subject": "  "},
        {"subject": "x" * 151},
        {"message": " \n "},
        {"message": "x" * 5001},
        {"message": None},
    ],
)
def test_wrong_or_empty_fields_are_refused(client, mailer, changes):
    assert send(client, **changes).status_code == 422
    assert mailer.sent == []


def test_a_subject_stays_on_one_line(client, mailer):
    send(client, subject="Hello\r\nBcc: someone@example.com")
    assert mailer.sent[0]["subject"] == "[Help] Hello Bcc: someone@example.com"


def test_a_robot_that_fills_the_hidden_field_sends_nothing(client, mailer):
    res = send(client, website="http://spam.example")
    assert res.status_code == 422
    assert mailer.sent == []


def test_five_a_day_for_each_person(client, mailer):
    me = auth(make_token(uuid.uuid4()))
    assert [send(client, me).status_code for _ in range(6)] == [204] * 5 + [429]
    assert send(client, auth(make_token(uuid.uuid4()))).status_code == 204
    assert len(mailer.sent) == 6


def test_a_daily_total_for_everyone_who_is_not_signed_in(client, mailer, monkeypatch):
    monkeypatch.setenv("QUOTA_CONTACT_SIGNED_OUT_PER_DAY", "2")
    from app.core.config import get_settings

    get_settings.cache_clear()
    assert [send(client).status_code for _ in range(3)] == [204, 204, 429]
    # People who are signed in can still write.
    assert send(client, auth(make_token())).status_code == 204
    get_settings.cache_clear()


def test_a_message_that_was_not_sent_says_so_and_is_not_counted(client, mailer):
    me = auth(make_token(uuid.uuid4()))
    mailer.fail = True
    assert [send(client, me).status_code for _ in range(7)] == [503] * 7
    mailer.fail = False
    assert send(client, me).status_code == 204


def test_nothing_typed_reaches_the_logs(client, mailer, caplog):
    mailer.fail = True
    logger = logging.getLogger("app")
    logger.addHandler(caplog.handler)
    try:
        send(client)
    finally:
        logger.removeHandler(caplog.handler)
    assert "omar.test" not in caplog.text
    assert "question" not in caplog.text


# ------------------------------------------------------------------ the two ways of sending


def answering(status, calls):
    def handle(request):
        calls.append(request)
        return httpx.Response(status, json={})

    return httpx.Client(transport=httpx.MockTransport(handle))


def test_the_live_service_gets_one_recipient_and_the_reply_address():
    calls = []
    mail.Brevo("test-key", answering(201, calls)).send("a@example.com", "Hi", "Text")
    [req] = calls
    body = json.loads(req.content)
    assert str(req.url) == "https://api.brevo.com/v3/smtp/email"
    assert req.headers["api-key"] == "test-key"
    assert body["to"] == [{"email": mail.INBOX}]
    assert body["replyTo"] == {"email": "a@example.com"}
    assert body["textContent"] == "Text"
    assert "cc" not in body
    assert "bcc" not in body


@pytest.mark.parametrize("status", [400, 401, 429, 500])
def test_a_refusal_is_a_failure(status):
    with pytest.raises(mail.MailUnavailable) as caught:
        mail.Brevo("test-key", answering(status, [])).send("a@example.com", "Hi", "Text")
    assert "a@example.com" not in str(caught.value)
    assert "test-key" not in str(caught.value)


def test_no_connection_is_a_failure():
    def broken(request):
        raise httpx.ConnectError("no route", request=request)

    with pytest.raises(mail.MailUnavailable):
        mail.Brevo("k", httpx.Client(transport=httpx.MockTransport(broken))).send(
            "a@b.co", "s", "t"
        )


def test_which_service_is_used():
    live = Settings(_env_file=None, environment="production", brevo_api_key="k")
    assert isinstance(mail.choose(live), mail.Brevo)
    # Without a key the live site must say it couldn't send, never drop the message quietly.
    with pytest.raises(mail.MailUnavailable):
        mail.choose(Settings(_env_file=None, environment="production")).send("a@b.co", "s", "t")
    assert isinstance(
        mail.choose(Settings(_env_file=None, environment="development")), mail.Mailpit
    )


# ------------------------------------------- the weekly check that keeps the key from expiring


def test_the_check_makes_the_same_call_but_sends_nothing():
    calls = []
    mail.Brevo("test-key", answering(201, calls)).check()
    [req] = calls
    body = json.loads(req.content)
    assert str(req.url) == "https://api.brevo.com/v3/smtp/email"
    assert req.headers["api-key"] == "test-key"
    assert body["headers"] == {"X-Sib-Sandbox": "drop"}
    assert body["to"] == [{"email": mail.INBOX}]


def test_a_real_message_is_never_in_test_mode():
    calls = []
    mail.Brevo("test-key", answering(201, calls)).send("a@example.com", "Hi", "Text")
    assert "headers" not in json.loads(calls[0].content)


def test_the_scheduled_check_runs_once_and_a_failure_is_tried_again(mailer, storage, llm):
    def schedule():
        with get_sessionmaker()() as s, s.begin():
            s.execute(text(MAIL_CHECK_SQL))

    def run():
        worker.drain(WorkerDeps(storage=storage, llm=llm, mailer=mailer), budget_s=10)
        with get_sessionmaker()() as s:
            return s.execute(text("select status, attempts from jobs_queue order by id")).all()

    schedule()
    schedule()  # already waiting: not doubled
    assert run() == [("done", 1)]
    assert mailer.checks == 1
    assert mailer.sent == []

    mailer.fail = True
    schedule()
    assert run()[-1] == ("queued", 1)
