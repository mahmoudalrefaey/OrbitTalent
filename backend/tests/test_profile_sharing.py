"""Making a profile public: off until the person agrees, and only what they chose."""

import json
import uuid

import pytest

from app.services import candidate_profile
from tests.conftest import auth, make_token
from tests.test_candidate_profile import WORK
from tests.test_profile_details import PERSONAL, PHOTO, URL, patch, picture

pytestmark = pytest.mark.usefixtures("db_clean")

SHARING = f"{URL}/sharing"
AGREED = "2026-12-30"
PRIVATE = {
    "phone": "+20 100 555 0101",
    "phone2": "+20 100 555 0102",
}


@pytest.fixture
def me():
    return auth(make_token(uuid.uuid4(), email="omar@example.com", account_type="candidate"))


def fill(client, me):
    client.patch("/api/me", json={"name": "Omar Test"}, headers=me)
    return patch(
        client,
        me,
        about={
            **PRIVATE,
            "headline": "Backend Engineer",
            "summary": "I build payment systems.",
            "city": "Giza",
            "country": "Egypt",
            "level": "experienced",
            "years": 7,
            "portfolio": "https://omar.example.com",
            "links": ["https://github.com/omar-test"],
        },
        work=[WORK],
        education=[{"degree": "Physics", "school": "Cairo University"}],
        skills={"skills": ["Python"], "languages": ["Arabic"], "certificates": [{"name": "CKA"}]},
        projects=[{"name": "Ledger"}],
        achievements=[{"title": "Best thesis"}],
        wishes={"search": "looking", "salary": 60123, "currency": "EGP", "visa": "Needs a permit"},
        personal=PERSONAL,
    )


def share(client, me, **body):
    return client.put(SHARING, json={"on": True, "consent": AGREED, **body}, headers=me)


def public(client, slug):
    return client.get(f"/api/public/profiles/{slug}")


def test_a_profile_is_private_until_the_person_agrees(client, me):
    sharing = fill(client, me)["sharing"]
    assert sharing["on"] is False
    assert sharing["slug"] == ""
    res = client.put(SHARING, json={"on": True, "show": ["work"]}, headers=me)
    assert res.status_code == 422
    assert client.get(URL, headers=me).json()["sharing"]["on"] is False


def test_private_details_are_hidden_unless_chosen(client, me):
    fill(client, me)
    sharing = share(client, me).json()["sharing"]
    assert sharing["on"] is True
    assert not {"email", "phone", "salary", "visa", *PERSONAL} & set(sharing["show"])

    res = public(client, sharing["slug"])
    assert res.status_code == 200
    assert res.headers["X-Robots-Tag"] == "noindex, nofollow"
    assert res.headers["Cache-Control"] == "no-store"
    seen = res.json()
    assert seen["name"] == "Omar Test"
    assert seen["about"]["headline"] == "Backend Engineer"
    assert seen["work"][0]["title"] == WORK["title"]
    assert seen["wishes"]["search"] == "looking"
    text = json.dumps(seen)
    for secret in (*PRIVATE.values(), "omar@example.com", "60123", "EGP", "permit"):
        assert secret not in text
    assert set(seen["personal"].values()) == {""}


@pytest.mark.parametrize("part", candidate_profile.CAN_SHOW)
def test_each_part_is_shown_only_when_its_switch_is_on(client, me, storage, part):
    fill(client, me)
    client.put(PHOTO, files={"file": ("me.jpg", picture(), "image/jpeg")}, headers=me)
    slug = share(client, me, show=[]).json()["sharing"]["slug"]
    bare = public(client, slug).json()
    assert (bare["name"], bare["about"]["headline"]) == ("Omar Test", "Backend Engineer")

    share(client, me, show=[part])
    seen = public(client, slug).json()
    changed = {
        f"{k}.{f}" if isinstance(v, dict) else k
        for k, v in seen.items()
        for f in (v if isinstance(v, dict) else [""])
        if (v[f] != bare[k][f] if isinstance(v, dict) else v != bare[k])
    }
    assert changed == {
        "photo": {"photo"},
        "place": {"about.city", "about.country"},
        "links": {"about.links", "about.portfolio"},
        "work": {"work", "about.level", "about.years"},
        "education": {"education"},
        "skills": {"skills.skills", "skills.languages", "skills.certificates"},
        "projects": {"projects"},
        "achievements": {"achievements"},
        "wishes": {"wishes.search"},
        "salary": {"wishes.salary", "wishes.currency"},
        "visa": {"wishes.visa"},
        "email": {"email"},
        "phone": {"about.phone", "about.phone2"},
    }.get(part, {f"personal.{part}"})
    photo = client.get(f"/api/public/profiles/{slug}/photo")
    assert photo.status_code == (200 if part == "photo" else 404)


def test_switching_off_stops_the_link_and_switching_on_again_keeps_it(client, me):
    fill(client, me)
    slug = share(client, me, show=["work"]).json()["sharing"]["slug"]
    off = client.put(SHARING, json={"on": False}, headers=me).json()["sharing"]
    assert (off["on"], off["show"]) == (False, ["work"])
    gone, never = public(client, slug), public(client, "never-existed")
    assert gone.status_code == never.status_code == 404
    assert gone.json() == never.json()
    assert client.get(f"/api/public/profiles/{slug}/photo").status_code == 404
    assert share(client, me).json()["sharing"] == {"on": True, "slug": slug, "show": ["work"]}


def test_choices_can_change_without_agreeing_again(client, me):
    fill(client, me)
    slug = share(client, me, show=["work"]).json()["sharing"]["slug"]
    res = client.put(SHARING, json={"on": True, "show": ["skills"]}, headers=me)
    assert res.status_code == 200
    assert public(client, slug).json()["work"] == []


def test_clearing_the_profile_ends_the_link(client, me):
    fill(client, me)
    slug = share(client, me).json()["sharing"]["slug"]
    client.delete(URL, headers=me)
    assert public(client, slug).status_code == 404
    assert client.get(URL, headers=me).json()["sharing"]["on"] is False


def test_hiring_teams_cannot_change_sharing(client):
    hr = auth(make_token(uuid.uuid4(), account_type="hr"))
    assert share(client, hr).status_code == 403
