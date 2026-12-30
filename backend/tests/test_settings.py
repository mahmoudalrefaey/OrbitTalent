"""What people can change in Settings (name, role, company) and the copy of their data."""

import io
import json
import uuid
import zipfile

import pytest

from app.core.db import get_sessionmaker
from app.models import Membership, Profile, Workspace
from tests.conftest import auth, make_token
from tests.cvfiles import make_pdf
from tests.test_candidates import ready_job, upload
from tests.test_coach import PDF, assessed, coach_llm, upload_cv  # noqa: F401

pytestmark = pytest.mark.usefixtures("db_clean")


def person(account_type="candidate", uid=None, **meta):
    return auth(make_token(uid or uuid.uuid4(), account_type=account_type, user_metadata=meta))


# ------------------------------------------------------------------ name, role and company


def test_name_starts_from_sign_up_and_stays_as_the_person_set_it(client):
    uid = uuid.uuid4()
    me = person(uid=uid, full_name="  Omar   Test ")
    assert client.get("/api/me", headers=me).json()["name"] == "Omar Test"

    res = client.patch("/api/me", json={"name": " Omar  A. Test "}, headers=me)
    assert res.status_code == 200, res.text
    assert res.json()["name"] == "Omar A. Test"
    # Google writes its own name into the sign-in again; ours stays.
    again = person(uid=uid, name="Someone Else")
    assert client.get("/api/me", headers=again).json()["name"] == "Omar A. Test"


def test_name_before_choosing_a_side(client):
    res = client.get("/api/me", headers=person(None, name="Nour Test"))
    assert res.json()["name"] == "Nour Test"
    assert client.patch("/api/me", json={"name": "N"}, headers=person(None)).status_code == 403


@pytest.mark.parametrize("name", ["", "   ", "x" * 121, None])
def test_name_cannot_be_empty_or_huge(client, name):
    me = person(name="Omar")
    assert client.patch("/api/me", json={"name": name}, headers=me).status_code == 422
    assert client.get("/api/me", headers=me).json()["name"] == "Omar"


@pytest.mark.parametrize("meta", [{"name": 5}, {"name": ["x"]}, {}, {"name": "y" * 500}])
def test_odd_sign_up_details_never_break_sign_in(client, meta):
    res = client.get("/api/me", headers=person("hr", **meta))
    assert res.status_code == 200
    assert len(res.json()["name"]) <= 120


def test_sign_up_saves_company_and_role(client):
    me = person("hr", name="Sara", company=" Acme  Inc. ", job_title="Recruiter")
    first = client.get("/api/me", headers=me).json()
    assert first["workspace"]["name"] == "Acme Inc."
    assert first["job_title"] == "Recruiter"


def test_role_can_change_and_be_cleared_for_good(client):
    me = person("hr", job_title="Recruiter")
    client.get("/api/me", headers=me)
    assert client.patch("/api/me", json={"job_title": "Head"}, headers=me).json()["job_title"] == (
        "Head"
    )
    assert client.patch("/api/me", json={"job_title": " "}, headers=me).json()["job_title"] == ""
    assert client.get("/api/me", headers=me).json()["job_title"] == ""


def test_company_from_the_token_never_renames_an_existing_one(client):
    uid = uuid.uuid4()
    client.get("/api/me", headers=person("hr", uid=uid, company="Acme"))
    later = client.get("/api/me", headers=person("hr", uid=uid, company="Other")).json()
    assert later["workspace"]["name"] == "Acme"


def test_only_admins_rename_the_company(client):
    uid = uuid.uuid4()
    me = person("hr", uid=uid, company="Acme")
    client.get("/api/me", headers=me)
    ok = client.patch("/api/hr/workspace", json={"name": " Acme  Two "}, headers=me)
    assert ok.json()["name"] == "Acme Two"
    assert client.patch("/api/hr/workspace", json={"name": "  "}, headers=me).status_code == 422
    with get_sessionmaker()() as s, s.begin():
        s.query(Membership).filter_by(user_id=uid).update({"role": "member"})
    assert client.patch("/api/hr/workspace", json={"name": "X"}, headers=me).status_code == 403
    with get_sessionmaker()() as s:
        assert s.query(Workspace).one().name == "Acme Two"


def test_changing_details_touches_only_your_own(client):
    a, b = uuid.uuid4(), uuid.uuid4()
    client.get("/api/me", headers=person(uid=b, name="Bea"))
    client.patch("/api/me", json={"name": "Ali"}, headers=person(uid=a))
    with get_sessionmaker()() as s:
        assert (s.get(Profile, a).name, s.get(Profile, b).name) == ("Ali", "Bea")


# ------------------------------------------------------------------ download my data


def unzip(res) -> zipfile.ZipFile:
    assert res.status_code == 200, res.text
    assert res.headers["content-type"] == "application/zip"
    assert res.headers["cache-control"] == "no-store"
    z = zipfile.ZipFile(io.BytesIO(res.content))
    assert z.testzip() is None
    return z


def test_job_seeker_download_has_their_data_and_nobody_elses(client, storage, coach_llm):  # noqa: F811
    me, other = person(name="Omar"), person(name="Bea")
    mine, theirs = make_pdf(), make_pdf(["Someone else entirely."])
    upload_cv(client, other, data=theirs, name="bea.pdf")
    assessed(client, me, storage, coach_llm, data=mine, name="omar.pdf")

    z = unzip(client.get("/api/me/export", headers=me))
    cvs = [n for n in z.namelist() if n.startswith("cvs/")]
    assert len(cvs) == 1 and cvs[0].endswith("omar.pdf")
    assert z.read(cvs[0]) == mine
    account = json.loads(z.read("account.json"))
    assert account["name"] == "Omar" and account["account_type"] == "candidate"
    assert len(json.loads(z.read("assessments.json"))) == 1
    assert json.loads(z.read("assessments.json"))[0]["review"]["summary"]
    assert json.loads(z.read("tailored.json")) == []
    assert "bea" not in " ".join(z.namelist())
    assert all(b"Bea" not in z.read(n) for n in z.namelist())
    assert "READ ME.txt" in z.namelist()


def test_a_missing_file_is_named_and_the_rest_still_comes(client, storage):
    me = person()
    upload_cv(client, me, name="gone.pdf")
    storage.objects.clear()
    z = unzip(client.get("/api/me/export", headers=me))
    assert "gone.pdf" in z.read("READ ME.txt").decode()


def test_storage_down_gives_no_half_download(client, storage):
    me = person()
    upload_cv(client, me)
    storage.fail = True
    assert client.get("/api/me/export", headers=me).status_code == 503


def test_hiring_team_download_leaves_out_other_peoples_cvs(client, storage, llm):
    me = person("hr", name="Sara", company="Acme")
    job_id = ready_job(client, me)
    upload(client, me, job_id, ("jane.pdf", make_pdf(), PDF))
    ready_job(client, person("hr", company="Rival"))

    z = unzip(client.get("/api/me/export", headers=me))
    assert json.loads(z.read("account.json"))["company"] == "Acme"
    roles = json.loads(z.read("roles.json"))
    assert [r["id"] for r in roles] == [job_id]
    assert roles[0]["criteria"]["required_skills"]
    everything = b"".join(z.read(n) for n in z.namelist()) + " ".join(z.namelist()).encode()
    assert b"jane" not in everything and b"Rival" not in everything


def test_download_needs_an_account_and_has_a_daily_limit(client):
    assert client.get("/api/me/export").status_code == 401
    assert client.get("/api/me/export", headers=person(None)).status_code == 403
    me = person()
    codes = [client.get("/api/me/export", headers=me).status_code for _ in range(6)]
    assert codes == [200] * 5 + [429]
