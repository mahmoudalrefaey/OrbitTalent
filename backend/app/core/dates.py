"""Months as people write them. Saved as "2022-01", or "2022" when there's no month."""

import re
import unicodedata

_SHORT = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
_NAMES = (
    "jan january يناير كانون-الثاني",
    "feb february فبراير شباط",
    "mar march مارس آذار اذار",
    "apr april أبريل ابريل إبريل نيسان",
    "may مايو أيار ايار",
    "jun june يونيو يونيه حزيران",
    "jul july يوليو يوليه تموز",
    "aug august أغسطس اغسطس آب",
    "sep sept september سبتمبر أيلول ايلول",
    "oct october أكتوبر اكتوبر تشرين-الأول تشرين-الاول",
    "nov november نوفمبر تشرين-الثاني",
    "dec december ديسمبر كانون-الأول كانون-الاول",
)
_MONTHS = {n.replace("-", " "): i for i, ns in enumerate(_NAMES, 1) for n in ns.split()}
_NOW = {
    "present", "current", "currently", "now", "today", "ongoing", "to date", "to present",
    "till now", "until now", "الآن", "الان", "حتى الآن", "حتى الان", "حاليا", "حاليًا", "مستمر",
}  # fmt: skip
_YEAR = r"(?P<y>(?:19|20)\d\d)"
_NAME = r"(?P<name>[^\W\d_]+(?: [^\W\d_]+)?)"
_GAP = r"[\s.,/\-]+"
_FORMS = [
    re.compile(p)
    for p in (
        _YEAR,
        rf"{_YEAR}[\-/.](?P<m>\d\d?)",
        rf"(?P<m>\d\d?)[\-/.]{_YEAR}",
        _NAME + _GAP + _YEAR,
        _YEAR + _GAP + _NAME,
    )
]


def _plain(text: str) -> str:
    digits = "".join(str(unicodedata.digit(c)) if c.isdigit() else c for c in text)
    return " ".join(digits.split()).casefold()


def to_month(text: str) -> str | None:
    """ "Jan 2022" as "2022-01". None when it isn't clearly one month or year."""
    for form in _FORMS:
        if found := form.fullmatch(_plain(text)):
            parts = found.groupdict()
            if "name" not in parts and "m" not in parts:
                return parts["y"]
            month = _MONTHS.get(parts["name"]) if "name" in parts else int(parts["m"])
            return f"{parts['y']}-{month:02}" if month and month <= 12 else None
    return None


def is_now(text: str) -> bool:
    return _plain(text).strip(".") in _NOW


def in_words(saved: str) -> str:
    """ "2022-01" as "Jan 2022"; anything else as it is."""
    found = re.fullmatch(r"(\d{4})-(\d\d)", saved)
    return f"{_SHORT[int(found[2]) - 1]} {found[1]}" if found else saved
