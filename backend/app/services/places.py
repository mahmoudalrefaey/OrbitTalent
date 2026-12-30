"""An internet address turned into a country, on our own server: nobody's address is sent
to another company.

The list is `user-country` from the ip-location-db project (public domain), packed by
`app.cli build-places` into app/data/places.bin: for IPv4 and IPv6, where each range starts and
which country it belongs to. About 10 bytes a range, so it fits easily in a small server.
IPv6 is kept to the first 64 bits, the part that says which network it is.
"""

import json
import lzma
import sys
from array import array
from bisect import bisect_right
from collections.abc import Iterable
from functools import lru_cache
from ipaddress import IPv6Address, ip_address
from pathlib import Path

PLACES_PATH = Path(__file__).resolve().parents[1] / "data" / "places.bin"
UNKNOWN = 0  # the first entry of `codes`

Row = tuple[str, str, str]  # first address, last address, two-letter country


class Places:
    def __init__(self, codes: list[str], v4: tuple[array, bytes], v6: tuple[array, bytes]) -> None:
        self._codes = codes
        self.v4_starts, self._v4_countries = v4
        self.v6_starts, self._v6_countries = v6

    @classmethod
    def load(cls, packed: bytes) -> "Places":
        head, _, body = lzma.decompress(packed).partition(b"\n")
        info = json.loads(head)
        view, tables = memoryview(body), []
        for kind, count in (("I", info["v4"]), ("Q", info["v6"])):
            starts = array(kind)
            size = count * starts.itemsize
            starts.frombytes(view[:size])
            if sys.byteorder == "big":
                starts.byteswap()
            tables.append((starts, bytes(view[size : size + count])))
            view = view[size + count :]
        return cls(info["codes"], *tables)

    def country(self, address: str | None) -> str | None:
        """The two-letter country code, or None when we don't know."""
        try:
            ip = ip_address(address or "")
        except ValueError:
            return None
        if isinstance(ip, IPv6Address) and ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        if isinstance(ip, IPv6Address):
            starts, countries, wanted = self.v6_starts, self._v6_countries, int(ip) >> 64
        else:
            starts, countries, wanted = self.v4_starts, self._v4_countries, int(ip)
        at = bisect_right(starts, wanted) - 1
        return (self._codes[countries[at]] or None) if at >= 0 else None


def pack(v4: Iterable[Row], v6: Iterable[Row]) -> bytes:
    codes = [""]
    small = _table(v4, codes, "I", drop_bits=0)
    large = _table(v6, codes, "Q", drop_bits=64)
    if len(codes) > 256:
        raise ValueError("more countries than fit in one byte")
    head = json.dumps({"codes": codes, "v4": len(small[0]), "v6": len(large[0])}).encode()
    parts = [head, b"\n"]
    for starts, countries in (small, large):
        if sys.byteorder == "big":
            starts.byteswap()
        parts += [starts.tobytes(), bytes(countries.tolist())]
    return lzma.compress(b"".join(parts), preset=9)


def _table(rows: Iterable[Row], codes: list[str], kind: str, drop_bits: int):
    starts, countries = array(kind), array("H")

    def begin(at: int, country: int) -> None:
        if (countries[-1] if countries else UNKNOWN) != country:
            starts.append(at)
            countries.append(country)

    free, previous = 0, -1  # the first number no range has claimed yet
    for first, last, code in rows:
        start, end = int(ip_address(first)), int(ip_address(last))
        if start <= previous or end < start:
            raise ValueError(f"ranges are not in order at {first}")
        previous = end
        # Two ranges can share a network once the last bits are dropped: the first one keeps it.
        start, end = max(start >> drop_bits, free), end >> drop_bits
        if start > end:
            continue
        if not (len(code) == 2 and code.isascii() and code.isupper()):
            code = ""
        if code not in codes:
            codes.append(code)
        if start > free:
            begin(free, UNKNOWN)
        begin(start, codes.index(code))
        free = end + 1
    if free < 1 << (array(kind).itemsize * 8):
        begin(free, UNKNOWN)
    return starts, countries


def read(path: Path = PLACES_PATH) -> Places:
    if not path.exists():
        return Places([""], (array("I"), b""), (array("Q"), b""))
    return Places.load(path.read_bytes())


@lru_cache
def get_places() -> Places:
    return read()
