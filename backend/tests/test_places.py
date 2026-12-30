"""An internet address turned into a country, from our own packed list."""

import pytest

from app import cli
from app.services import places

V4 = [
    ("1.0.0.0", "1.0.0.255", "AU"),
    ("1.0.1.0", "1.0.1.255", "AU"),
    # a gap: 1.0.2.0/24
    ("1.0.3.0", "1.0.3.255", "EG"),
    ("223.0.0.0", "223.255.255.255", "JP"),
]
V6 = [
    ("2001:db8::", "2001:db8:0:ffff:ffff:ffff:ffff:ffff", "EG"),
    ("2001:db9::", "2001:db9:0:0:7fff:ffff:ffff:ffff", "FR"),
    ("2001:db9:0:0:8000::", "2001:db9:0:1:ffff:ffff:ffff:ffff", "DE"),
]


@pytest.fixture(scope="module")
def table():
    return places.Places.load(places.pack(V4, V6))


@pytest.mark.parametrize(
    ("address", "country"),
    [
        ("1.0.0.0", "AU"),
        ("1.0.1.255", "AU"),
        ("1.0.2.7", None),  # in the gap
        ("1.0.3.9", "EG"),
        ("0.0.0.1", None),
        ("223.255.255.255", "JP"),
        ("224.0.0.1", None),  # after the last range
        ("2001:db8::1", "EG"),
        ("2001:db9::1", "FR"),
        ("2001:db9:0:1::1", "DE"),
        ("2001:dba::1", None),
        ("::ffff:1.0.3.9", "EG"),  # IPv4 written as IPv6
        ("192.168.1.4", None),
        ("127.0.0.1", None),
        ("::1", None),
        ("", None),
        (None, None),
        ("not an address", None),
    ],
)
def test_country_of_an_address(table, address, country):
    assert table.country(address) == country


def test_neighbouring_ranges_of_one_country_are_joined():
    joined = places.Places.load(places.pack(V4[:2], []))
    assert len(joined.v4_starts) == 2  # AU, then unknown


def test_odd_country_codes_are_unknown():
    odd = places.Places.load(places.pack([("1.0.0.0", "1.0.0.255", "")], []))
    assert odd.country("1.0.0.1") is None


def test_ranges_out_of_order_are_refused():
    with pytest.raises(ValueError, match="order"):
        places.pack(list(reversed(V4)), [])


def test_build_places_packs_two_downloaded_files(tmp_path, monkeypatch):
    out = tmp_path / "data" / "places.bin"
    monkeypatch.setattr(places, "PLACES_PATH", out)
    for name, rows in (("v4.csv", V4), ("v6.csv", V6)):
        (tmp_path / name).write_text("".join(",".join(row) + "\n" for row in rows))
    cli.main(["build-places", str(tmp_path / "v4.csv"), str(tmp_path / "v6.csv")])
    assert places.read(out).country("1.0.3.9") == "EG"
    assert places.read(out).country("2001:db9:0:1::1") == "DE"


def test_without_the_list_every_place_is_unknown(tmp_path):
    assert places.read(tmp_path / "missing.bin").country("1.0.0.1") is None
