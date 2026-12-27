"""Profile basics read from CV text without AI: location and years of experience.

The cascade's AI step reads the full profile, but CVs filtered out before it (keyword gate,
requirement match) would otherwise show no location or experience at all. These rules are
deliberately conservative: when nothing clear is found, the field stays empty.
"""

import re
from dataclasses import dataclass
from datetime import date

from app.services.parsing import chunk, is_heading

_COUNTRY_NAMES = (
    "Afghanistan|Albania|Algeria|Andorra|Angola|Argentina|Armenia|Australia|Austria|"
    "Azerbaijan|Bahamas|Bahrain|Bangladesh|Barbados|Belarus|Belgium|Belize|Benin|Bhutan|"
    "Bolivia|Bosnia and Herzegovina|Botswana|Brazil|Brunei|Bulgaria|Burkina Faso|Burundi|"
    "Cambodia|Cameroon|Canada|Cape Verde|Chad|Chile|China|Colombia|Comoros|Congo|Costa Rica|"
    "Croatia|Cuba|Cyprus|Czech Republic|Czechia|Denmark|Djibouti|Dominica|"
    "Dominican Republic|Ecuador|Egypt|El Salvador|Eritrea|Estonia|Eswatini|Ethiopia|Fiji|"
    "Finland|France|Gabon|Gambia|Georgia|Germany|Ghana|Greece|Grenada|Guatemala|Guinea|"
    "Guyana|Haiti|Honduras|Hong Kong|Hungary|Iceland|India|Indonesia|Iran|Iraq|Ireland|"
    "Israel|Italy|Ivory Coast|Jamaica|Japan|Jordan|Kazakhstan|Kenya|Kosovo|Kuwait|"
    "Kyrgyzstan|Laos|Latvia|Lebanon|Lesotho|Liberia|Libya|Liechtenstein|Lithuania|"
    "Luxembourg|Madagascar|Malawi|Malaysia|Maldives|Mali|Malta|Mauritania|Mauritius|Mexico|"
    "Moldova|Monaco|Mongolia|Montenegro|Morocco|Mozambique|Myanmar|Namibia|Nepal|"
    "Netherlands|New Zealand|Nicaragua|Niger|Nigeria|North Korea|North Macedonia|Norway|"
    "Oman|Pakistan|Palestine|Panama|Papua New Guinea|Paraguay|Peru|Philippines|Poland|"
    "Portugal|Qatar|Romania|Russia|Rwanda|Saudi Arabia|Senegal|Serbia|Seychelles|"
    "Sierra Leone|Singapore|Slovakia|Slovenia|Somalia|South Africa|South Korea|South Sudan|"
    "Spain|Sri Lanka|Sudan|Suriname|Sweden|Switzerland|Syria|Taiwan|Tajikistan|Tanzania|"
    "Thailand|Togo|Trinidad and Tobago|Tunisia|Turkey|Turkiye|Turkmenistan|Uganda|Ukraine|"
    "United Arab Emirates|United Kingdom|United States|Uruguay|Uzbekistan|Venezuela|Vietnam|"
    "Yemen|Zambia|Zimbabwe"
)
_ALIASES = {
    "usa": "United States",
    "us": "United States",
    "u.s.": "United States",
    "u.s.a.": "United States",
    "united states of america": "United States",
    "uk": "United Kingdom",
    "u.k.": "United Kingdom",
    "great britain": "United Kingdom",
    "england": "United Kingdom",
    "scotland": "United Kingdom",
    "wales": "United Kingdom",
    "uae": "United Arab Emirates",
    "ksa": "Saudi Arabia",
    "the netherlands": "Netherlands",
    "holland": "Netherlands",
    "czech republic": "Czechia",
    "türkiye": "Turkey",
    "turkiye": "Turkey",
    "côte d'ivoire": "Ivory Coast",
}
COUNTRIES = {n.casefold(): n for n in _COUNTRY_NAMES.split("|")} | _ALIASES
US_STATES = set(
    "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH "
    "NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split()
)

_SEGMENTS = re.compile(r"\s*[|·•;\t]\s*")
_LABEL = re.compile(r"^(?:location|address|based in|lives in)\s*[:\-]?\s*", re.I)
_PLACE = re.compile(r"^[^\W\d_][^\W\d_ .'\-]*(?:[ .'\-][^\W\d_]+)*$")

_MONTHS = {
    m: i
    for i, names in enumerate(
        [
            ("jan", "january"),
            ("feb", "february"),
            ("mar", "march"),
            ("apr", "april"),
            ("may",),
            ("jun", "june"),
            ("jul", "july"),
            ("aug", "august"),
            ("sep", "sept", "september"),
            ("oct", "october"),
            ("nov", "november"),
            ("dec", "december"),
        ],
        start=1,
    )
    for m in names
}
_POINT = r"(?:(?P<{p}m>[A-Za-z]{{3,9}})\.?\s+|(?P<{p}n>\d{{1,2}})/)?(?P<{p}y>(?:19|20)\d{{2}})"
_RANGE = re.compile(
    _POINT.format(p="s")
    + r"\s*(?:-|–|—|to|until)\s*(?:"
    + _POINT.format(p="e")
    + r"|(?P<now>present|current|now|today|date))",
    re.I,
)
_STATED = re.compile(r"\b(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\b(?!\s+old)(?:\s+of)?", re.I)


@dataclass
class Basics:
    city: str | None = None
    country: str | None = None
    experience_years: float | None = None


def basics(text: str, *, today: date | None = None) -> Basics:
    today = today or date.today()
    city, country = _location(text)
    return Basics(city=city, country=country, experience_years=_years(text, today))


def _country(name: str) -> str | None:
    return COUNTRIES.get(name.strip().strip(".").casefold()) or COUNTRIES.get(
        name.strip().casefold()
    )


def _place(segment: str) -> tuple[str | None, str | None] | None:
    seg = _LABEL.sub("", segment.strip())
    if not seg or "@" in seg or "http" in seg.casefold() or any(c.isdigit() for c in seg):
        return None
    inner = re.search(r"\(([^)]+)\)", seg)
    if inner and (c := _country(inner.group(1))):
        return None, c
    parts = [p.strip() for p in seg.split(",") if p.strip()]
    if not parts:
        return None
    last = parts[-1]
    country = _country(last) or ("United States" if last in US_STATES else None)
    if country is None:
        return None
    city = parts[-2] if len(parts) >= 2 and _PLACE.match(parts[-2]) else None
    if city and len(city) > 40:
        city = None
    return city, country


def _location(text: str) -> tuple[str | None, str | None]:
    lines = [ln.strip() for ln in text.split("\n") if ln.strip()]
    header: list[str] = []
    for ln in lines[:8]:
        if is_heading(ln):
            break
        header.append(ln)
    labelled = [ln for ln in lines[:20] if _LABEL.match(ln)]
    for ln in [*labelled, *header]:
        for seg in _SEGMENTS.split(ln):
            found = _place(seg)
            if found:
                return found
    return None, None


def _when(m: re.Match, p: str, *, end: bool) -> float | None:
    year = int(m.group(f"{p}y"))
    month_name, month_num = m.group(f"{p}m"), m.group(f"{p}n")
    month = None
    if month_name:
        month = _MONTHS.get(month_name.casefold())
        if month is None:
            return None  # "Python 2019" isn't a date range
    elif month_num and 1 <= int(month_num) <= 12:
        month = int(month_num)
    if month is None:
        return float(year)
    return year + (month if end else month - 1) / 12


def _years(text: str, today: date) -> float | None:
    sections = chunk(text)
    intro = " ".join(c.text for c in sections if c.section in ("contact", "summary"))
    stated = _STATED.search(intro)
    if stated:
        return min(float(stated.group(1)), 60.0)
    work = [c.text for c in sections if c.section == "experience"]
    if not work:
        work = [c.text for c in sections if c.section not in ("education", "certifications")]
    now = today.year + (today.month - 0.5) / 12
    spans: list[tuple[float, float]] = []
    for m in _RANGE.finditer("\n".join(work)):
        start = _when(m, "s", end=False)
        stop = now if m.group("now") else _when(m, "e", end=True)
        if start is None or stop is None or not 1950 <= start <= stop <= now + 1:
            continue
        spans.append((start, stop))
    if not spans:
        return None
    total, cur_start, cur_end = 0.0, *sorted(spans)[0]
    for s, e in sorted(spans)[1:]:
        if s > cur_end:
            total += cur_end - cur_start
            cur_start, cur_end = s, e
        else:
            cur_end = max(cur_end, e)
    total += cur_end - cur_start
    return round(min(total, 60.0), 1)
