"""Made-up people for CVs made from a profile. Nobody real."""

import json
from pathlib import Path

from app.schemas.profile import ProfilePatch

_PEOPLE = json.loads(Path(__file__).with_name("cv_people.json").read_text(encoding="utf-8"))
MAIL = "omar.test@example.com"
NAMES = {"en": "Omar Test", "ar": "عمر تست"}
KINDS = ("normal", "tech", "grad", "long", "short")
PERSONAL = ["birth", "nationality", "gender", "military", "marital", "licence"]


def person(lang: str = "en", kind: str = "normal") -> ProfilePatch:
    return ProfilePatch.model_validate(_PEOPLE[f"{lang}_{kind}"])
