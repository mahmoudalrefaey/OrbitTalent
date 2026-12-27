import pytest
from fastapi import APIRouter
from fastapi.testclient import TestClient

from app.tenancy import Candidate
from tests.conftest import auth, make_token

pytestmark = pytest.mark.usefixtures("db_clean")

# Stand-in candidate route until Phase 7 adds the real ones.
candidate_probe = APIRouter()


@candidate_probe.get("/me/coach-probe")
def coach_probe(ctx: Candidate) -> dict[str, str]:
    return {"user_id": str(ctx.user_id)}


@pytest.fixture
def client(app_factory) -> TestClient:
    return TestClient(app_factory(extra_routers=(candidate_probe,)))


def test_each_company_sees_only_its_workspace(client):
    a = make_token(account_type="hr", email="a@acme.example")
    b = make_token(account_type="hr", email="b@globex.example")
    ws_a = client.get("/api/hr/workspace", headers=auth(a)).json()
    ws_b = client.get("/api/hr/workspace", headers=auth(b)).json()
    assert ws_a["id"] != ws_b["id"]

    renamed = client.patch("/api/hr/workspace", json={"name": "Globex Hiring"}, headers=auth(b))
    assert renamed.status_code == 200
    assert client.get("/api/hr/workspace", headers=auth(a)).json()["name"] == "a's workspace"
    assert client.get("/api/hr/workspace", headers=auth(b)).json()["name"] == "Globex Hiring"


@pytest.mark.parametrize("account_type", ["candidate", None])
def test_non_hr_users_are_refused_hr_routes(client, account_type):
    token = auth(make_token(account_type=account_type))
    assert client.get("/api/hr/workspace", headers=token).status_code == 403
    assert client.patch("/api/hr/workspace", json={"name": "x"}, headers=token).status_code == 403


@pytest.mark.parametrize("account_type", ["hr", None])
def test_non_candidates_are_refused_candidate_routes(client, account_type):
    res = client.get("/api/me/coach-probe", headers=auth(make_token(account_type=account_type)))
    assert res.status_code == 403


def test_candidate_route_works_for_candidates(client):
    res = client.get("/api/me/coach-probe", headers=auth(make_token(account_type="candidate")))
    assert res.status_code == 200


def test_workspace_name_is_validated(client):
    token = auth(make_token(account_type="hr"))
    assert client.patch("/api/hr/workspace", json={"name": ""}, headers=token).status_code == 422
    long = client.patch("/api/hr/workspace", json={"name": "x" * 121}, headers=token)
    assert long.status_code == 422
