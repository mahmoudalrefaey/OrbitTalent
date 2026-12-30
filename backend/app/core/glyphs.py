"""Symbols that a font keeps under private codes.

Some fonts store a character under a code only that font understands. Inter does it for the
raised signs it puts between capitals and digits, so a CV made with Inter in Google Docs
gives U+E081 where the page shows "(". Any other font draws an empty box for it.
"""

import re
from collections.abc import Callable
from typing import Any

PRIVATE = re.compile("[\ue000-\uf8ff\U000f0000-\U000ffffd\U00100000-\U0010fffd]")

# From Inter's own glyph list (docs/lab/glyphinfo.json, release 3.11): U+E06B to U+E0A4.
_INTER = dict(
    zip(
        range(0xE06B, 0xE0A5),
        "013469" + "0123456789" + "013469" + "()[]{}@-–‒—•◦⁃‣◀▶:,.:;<>≤≥=≠+−×÷±≈~*",
        strict=True,
    )
)
# Bullets from the Symbol and Wingdings fonts. The first two are how Word writes its bullets.
_BULLETS = {0xF0B7: "•", 0xF0A7: "▪"}
_WINGDINGS = {**_BULLETS, 0xF0D8: "➢", 0xF0FC: "✓", 0xF0E0: "→", 0xF06C: "●", 0xF06E: "■"}


def is_inter(font: str) -> bool:
    name = font.split("+", 1)[-1]
    return re.match(r"Inter(?:Display|Variable|V)?(?![a-z])", name) is not None


def readable(text: str, font: str = "") -> str:
    """The text as the page shows it. A private symbol nobody can name becomes a space."""
    if not PRIVATE.search(text):
        return text
    if is_inter(font):
        known = _INTER
    elif "wingdings" in font.casefold():
        known = _WINGDINGS
    else:
        known = _BULLETS
    return PRIVATE.sub(" ", text.translate(known))


def writable(text: str, font: str, has: Callable[[int], bool]) -> str:
    """Text to write with a CV's own font. A shortened Inter may hold only the raised form of
    a sign, so that form is used where the usual one is missing."""
    if not is_inter(font):
        return text
    raised = {ch: code for code, ch in _INTER.items() if has(code)}
    return "".join(chr(raised[c]) if c in raised and not has(ord(c)) else c for c in text)


def mend(value: Any, font: str = "") -> Any:
    """`readable` for every text inside a saved value, with the spaces tidied."""
    if isinstance(value, str):
        if not PRIVATE.search(value):
            return value
        return re.sub(r"[^\S\n]+", " ", readable(value, font)).strip()
    if isinstance(value, list):
        return [mend(v, font) for v in value]
    if isinstance(value, dict):
        return {k: mend(v, font) for k, v in value.items()}
    return value
