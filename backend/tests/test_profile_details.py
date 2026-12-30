"""The full profile: dates, personal details, achievements and the photo."""

import io
import json
import struct
import uuid
import zipfile
import zlib

import pytest
from PIL import Image
from sqlalchemy import update

from app.core.dates import in_words, to_month
from app.core.db import get_sessionmaker
from app.models import CandidateProfile
from app.services import candidate_profile, privacy
from tests.conftest import auth, emailed_code, make_token
from tests.test_candidate_profile import WORK, tailor
from tests.test_coach import coach_llm, drain  # noqa: F401

pytestmark = pytest.mark.usefixtures("db_clean")

URL = "/api/me/profile"
PHOTO = f"{URL}/photo"
PERSONAL = {
    "birth": "1990-05-03",
    "gender": "female",
    "nationality": "Zambia",
    "military": "exempted",
    "marital": "widowed",
    "licence": "yes",
}


@pytest.fixture
def uid():
    return uuid.uuid4()


@pytest.fixture
def me(uid):
    return auth(make_token(uid, account_type="candidate", amr=emailed_code()))


def patch(client, me, **sections):
    res = client.patch(URL, json=sections, headers=me)
    assert res.status_code == 200, res.text
    return res.json()


# ------------------------------------------------------------------------------- dates


@pytest.mark.parametrize(
    ("typed", "saved"),
    [
        ("Jan 2022", "2022-01"),
        ("january, 2022", "2022-01"),
        ("Sept. 2020", "2020-09"),
        ("2022 March", "2022-03"),
        ("01/2022", "2022-01"),
        ("2022-1", "2022-01"),
        ("2022", "2022"),
        ("يناير 2022", "2022-01"),
        ("كانون الثاني ٢٠٢٢", "2022-01"),
        ("13/2022", None),
        ("Summer 2021", None),
        ("03/04/2021", None),
        ("Python 2019", None),
        ("", None),
    ],
)
def test_reading_a_date(typed, saved):
    assert to_month(typed) == saved


def test_a_saved_date_is_written_as_words():
    assert [in_words(x) for x in ("2022-01", "2022", "Summer 2021", "")] == [
        "Jan 2022",
        "2022",
        "Summer 2021",
        "",
    ]


def test_dates_are_read_and_the_newest_job_comes_first(client, me):
    p = patch(
        client,
        me,
        work=[
            {"title": "Unclear", "start": "Summer 2021", "end": "later"},
            {"title": "Old", "start": "Jan 2018", "end": "02/2020"},
            {"title": "Mid", "start": "2020", "end": "Mar 2023"},
            {"title": "Current", "start": "April 2019", "end": "Present"},
        ],
    )
    got = [(w["title"], w["start"], w["end"], w["now"]) for w in p["work"]]
    assert got == [
        ("Current", "2019-04", "", True),
        ("Mid", "2020", "2023-03", False),
        ("Old", "2018-01", "2020-02", False),
        ("Unclear", "Summer 2021", "later", False),
    ]


def test_a_profile_saved_before_this_still_opens(client, me, uid):
    patch(client, me, work=[WORK])
    with get_sessionmaker()() as s:
        s.execute(
            update(CandidateProfile)
            .where(CandidateProfile.user_id == uid)
            .values(
                work=[{"id": "a", "title": "Dev", "start": "Jan 2022", "end": "Present"}],
                skills={"skills": ["Go"], "languages": [], "certificates": ["CKA"]},
                education=[{"id": "b", "degree": "BSc", "end": "2019"}],
            )
        )
        s.commit()
    p = client.get(URL, headers=me).json()
    assert (p["work"][0]["start"], p["work"][0]["now"]) == ("2022-01", True)
    assert p["skills"]["certificates"] == [{"name": "CKA", "issuer": "", "year": ""}]
    assert p["education"][0]["kind"] == "degree"


# ------------------------------------------------------------------------------- details


def test_every_new_detail_is_saved(client, me):
    about = {"phone2": "+20 100 000 0002", "portfolio": "me.example.com", "level": "manager"}
    p = patch(
        client,
        me,
        personal=PERSONAL,
        about={**about, "years": 6},
        wishes={"types": ["full_time", "freelance"], "search": "open"},
        work=[{**WORK, "type": "internship", "place": "Cairo"}],
        education=[
            {"degree": "Physics", "level": "bachelor", "grade": "Good"},
            {"kind": "course", "degree": "Welding", "school": "Centre", "end": "Jun 2022"},
        ],
        skills={
            "certificates": [{"name": "CKA", "issuer": "CNCF", "year": "2024"}, {"name": "cka"}]
        },
        achievements=[{"kind": "award", "title": "Best project", "org": "Uni", "year": "2019"}],
    )
    assert p["personal"] == PERSONAL
    assert p["about"]["portfolio"] == "https://me.example.com" and p["about"]["years"] == 6
    assert p["wishes"]["types"] == ["full_time", "freelance"] and p["wishes"]["search"] == "open"
    assert p["work"][0]["type"] == "internship" and p["work"][0]["place"] == "Cairo"
    assert {e["kind"] for e in p["education"]} == {"degree", "course"}
    assert p["skills"]["certificates"] == [{"name": "CKA", "issuer": "CNCF", "year": "2024"}]
    assert p["achievements"][0]["id"]
    assert client.get(URL, headers=me).json() == p


@pytest.mark.parametrize("birth", ["2015-01-01", "1850-01-01", "2999-01-01", "03/05/1990"])
def test_a_birth_date_must_be_real_and_18_or_older(client, me, birth):
    res = client.patch(URL, json={"personal": {"birth": birth}}, headers=me)
    assert res.status_code == 422


def test_under_18_says_why(client, me):
    res = client.patch(URL, json={"personal": {"birth": "2015-01-01"}}, headers=me)
    assert "18 or older" in res.json()["detail"][0]["msg"]


@pytest.mark.parametrize(
    "body",
    [
        {"personal": {"gender": "x"}},
        {"achievements": [{"title": " "}]},
        {"skills": {"certificates": [{"name": "x" * 500}]}},
        {"about": {"portfolio": "javascript:alert(1)"}},
        {"about": {"years": 99}},
    ],
)
def test_wrong_details_are_refused(client, me, body):
    assert client.patch(URL, json=body, headers=me).status_code == 422


# ------------------------------------------------------------------------------- the AI


def test_the_ai_gets_dates_as_words_and_none_of_the_new_private_parts(client, me, uid):
    patch(
        client,
        me,
        personal=PERSONAL,
        about={"phone2": "+20 100 777 8899", "portfolio": "secret.example", "level": "manager"},
        wishes={"search": "looking", "types": ["shifts"]},
        achievements=[{"title": "Zeta medal"}],
        work=[{**WORK, "start": "Jan 2022", "end": "Present"}],
        education=[{"kind": "course", "degree": "Welding", "end": "2022-06"}],
        skills={"certificates": [{"name": "CKA", "issuer": "CNCF", "year": "2024"}]},
    )
    with get_sessionmaker()() as s:
        facts = candidate_profile.facts_for_ai(s, uid, privacy.Redactor(""))
    sent = "\n".join(f.safe for f in facts)
    assert "Jan 2022 - Present" in sent and "2022-01" not in sent
    assert "Course: Welding\nJun 2022" in sent
    assert "Certificate: CKA, CNCF, 2024" in sent
    private = ("1990", "female", "Zambia", "exempt", "widow", "licen", "8899", "secret.example")
    for word in (*private, "manager", "looking", "shifts", "Zeta"):
        assert word.casefold() not in sent.casefold(), word


def test_a_true_date_from_the_profile_passes_the_honesty_check(client, me, storage, coach_llm):  # noqa: F811
    patch(client, me, work=[{**WORK, "start": "Jan 2016", "end": "2019"}])
    text = "Maintained Django apps in Python, and Terraform since Jan 2016."
    edit = tailor(client, me, storage, coach_llm, text, ["P1"])["edits"][0]
    assert edit["status"] == "proposed", edit["problems"]


# ------------------------------------------------------------------------------- photo


def picture(size=(1200, 900), fmt="JPEG", mode="RGB", exif=None) -> bytes:
    out = io.BytesIO()
    im = Image.new(mode, size, "red" if mode == "RGB" else (255, 0, 0, 0))
    im.save(out, fmt, **({"exif": exif} if exif else {}))
    return out.getvalue()


def huge_png() -> bytes:
    """A few bytes that claim to be a 60,000 x 60,000 picture."""

    def part(kind: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
        )

    head = struct.pack(">IIBBBBB", 60_000, 60_000, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", head) + part(b"IDAT", zlib.compress(b"\0"))


def put(client, me, data):
    return client.put(PHOTO, files={"file": ("me.jpg", data, "image/jpeg")}, headers=me)


def test_a_photo_is_made_small_and_loses_its_hidden_details(client, me, uid, storage):
    exif = Image.Exif()
    exif[0x0112] = 6  # taken with the phone on its side
    exif[0x010F] = "SecretPhone"
    exif.get_ifd(0x8825)[2] = (30.0, 2.0, 40.0)  # GPS
    res = put(client, me, picture(exif=exif))
    assert res.status_code == 200, res.text
    assert res.json()["photo"]
    [(path, (data, mime))] = storage.objects.items()
    assert path.startswith(f"u/{uid}/") and mime == "image/jpeg"
    im = Image.open(io.BytesIO(data))
    assert im.format == "JPEG" and im.size == (600, 800)  # turned upright
    assert not im.getexif() and b"SecretPhone" not in data
    got = client.get(PHOTO, headers=me)
    assert got.content == data and got.headers["content-type"] == "image/jpeg"
    assert "no-store" in got.headers["cache-control"]


def test_a_see_through_png_gets_a_white_background(client, me, storage):
    assert put(client, me, picture((50, 50), "PNG", "RGBA")).status_code == 200
    [(data, _)] = storage.objects.values()
    assert min(Image.open(io.BytesIO(data)).getpixel((25, 25))) > 250


@pytest.mark.parametrize(
    "data",
    [b"", b"not a picture", picture((40, 40), "GIF"), picture()[:400], huge_png()],
    ids=["empty", "text", "gif", "cut short", "huge"],
)
def test_other_files_are_refused(client, me, storage, data):
    res = put(client, me, data)
    assert res.status_code == 422, res.text
    assert isinstance(res.json()["detail"], (str, list)) and not storage.objects


def test_a_photo_over_5_mb_is_refused(client, me, storage):
    assert put(client, me, b"\xff\xd8" + b"0" * (5 * 1024 * 1024)).status_code == 413
    assert not storage.objects


def test_only_the_owner_can_see_a_photo(client, me):
    put(client, me, picture())
    other = auth(make_token(account_type="candidate"))
    assert client.get(PHOTO, headers=other).status_code == 404
    assert client.get(URL, headers=other).json()["photo"] == ""
    assert client.get(PHOTO, headers=auth(make_token(account_type="hr"))).status_code == 403
    assert client.get(PHOTO).status_code == 401


def test_changing_or_removing_a_photo_deletes_the_old_file(client, me, storage, llm):
    first = put(client, me, picture()).json()["photo"]
    second = put(client, me, picture((30, 30))).json()["photo"]
    assert first != second
    drain(storage, llm)
    assert [p for p in storage.objects if second in p] == list(storage.objects)
    assert client.delete(PHOTO, headers=me).json()["photo"] == ""
    drain(storage, llm)
    assert not storage.objects
    assert client.get(PHOTO, headers=me).status_code == 404


@pytest.mark.parametrize("url", [URL, "/api/me/account"])
def test_clearing_the_profile_or_the_account_deletes_the_photo(client, me, storage, llm, url):
    put(client, me, picture())
    assert client.delete(url, headers=me).status_code == 204
    drain(storage, llm)
    assert not storage.objects


def test_saving_details_keeps_the_photo(client, me):
    photo = put(client, me, picture()).json()["photo"]
    assert patch(client, me, personal=PERSONAL)["photo"] == photo


def test_storage_being_down_is_explained(client, me, storage):
    storage.fail = True
    assert put(client, me, picture()).status_code == 503


def test_the_download_has_the_photo_and_the_new_details(client, me, storage):
    put(client, me, picture())
    patch(client, me, personal=PERSONAL, achievements=[{"title": "Best project"}])
    z = zipfile.ZipFile(io.BytesIO(client.get("/api/me/export", headers=me).content))
    saved = json.loads(z.read("profile.json"))
    assert saved["personal"] == PERSONAL and saved["achievements"][0]["title"] == "Best project"
    assert Image.open(io.BytesIO(z.read("photo.jpg"))).format == "JPEG"
    assert "photo.jpg" in z.read("READ ME.txt").decode()
