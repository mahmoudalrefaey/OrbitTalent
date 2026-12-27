import time
import uuid

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from tests.conftest import auth, make_token

# /api/me with no account type returns before touching the database, so these tests
# exercise token verification alone.


def _me(client, token):
    return client.get("/api/me", headers=auth(token))


def test_valid_token_is_accepted(client):
    uid = uuid.uuid4()
    res = _me(client, make_token(uid, account_type=None, email="a@example.com"))
    assert res.status_code == 200
    body = res.json()
    assert body["user_id"] == str(uid)
    assert body["email"] == "a@example.com"
    assert body["needs_account_type"] is True


def test_missing_header_is_401(client):
    res = client.get("/api/me")
    assert res.status_code == 401
    assert res.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize(
    "token_kwargs",
    [
        {"exp": int(time.time()) - 10},  # expired
        {"aud": "something-else"},  # wrong audience
        {"iss": "https://evil.example/auth/v1"},  # wrong issuer
        {"role": "anon"},  # an anon key, not a user session
        {"sub": None},  # no subject
        {"sub": "not-a-uuid"},
        {"exp": None},  # no expiry
    ],
)
def test_bad_claims_are_rejected(client, token_kwargs):
    res = _me(client, make_token(account_type=None, **token_kwargs))
    assert res.status_code == 401


def test_token_signed_by_another_key_is_rejected(client):
    other = ec.generate_private_key(ec.SECP256R1())
    assert _me(client, make_token(account_type=None, key=other)).status_code == 401


def test_hs256_token_is_rejected(client):
    # Algorithm-confusion guard: symmetric tokens are never accepted.
    token = make_token(account_type=None, key="guessable-secret" * 4, algorithm="HS256")
    assert _me(client, token).status_code == 401


def test_garbage_token_is_rejected(client):
    assert _me(client, "not.a.jwt").status_code == 401


def test_unknown_account_type_is_treated_as_unset(client):
    res = _me(client, make_token(account_type="admin"))
    assert res.status_code == 200
    assert res.json()["needs_account_type"] is True


def test_decode_helper_sanity():
    # The helper really produces ES256 tokens.
    header = jwt.get_unverified_header(make_token())
    assert header["alg"] == "ES256"
