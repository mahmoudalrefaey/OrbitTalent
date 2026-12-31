"""Typed text to safe LaTeX: every character is escaped, and Arabic and Latin runs each get
their own direction and font."""

import re
import unicodedata

# Written as character numbers, so nothing a person types can ever be a LaTeX command.
_SPECIAL = set("\\{}$&#%_^~`'\"-|<>[]")
_AR = "\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff"
_IS_AR = re.compile(f"[{_AR}]")
_SIGNS = re.compile(f"([^{_AR}\\s]+)")


def clean(text: str) -> str:
    text = unicodedata.normalize("NFC", text)
    return "".join(c for c in text if c == "\n" or unicodedata.category(c)[0] != "C")


def _esc(text: str) -> str:
    return "".join(f"\\char{ord(c)}{{}}" if c in _SPECIAL else c for c in text)


def _kind(c: str) -> str:
    if "٠" <= c <= "٩" or c.isdigit():
        return "N"
    if _IS_AR.match(c) and (unicodedata.bidirectional(c) in ("AL", "NSM", "R") or c in "،؛؟"):
        return "R"
    if unicodedata.bidirectional(c) in ("L",):
        return "L"
    return "-"


def reads_rtl(text: str, rtl: bool, joined: bool = False) -> bool:
    """An English sentence on an Arabic CV still reads left to right, and the other way round. A
    line that starts with the page's language, or is mostly in it, keeps the page's direction.
    `joined`: we put this line together, so one word in the page's language is enough."""
    words = [k for w in text.split() if (k := next((x for c in w if (x := _kind(c)) in "LR"), ""))]
    other = "L" if rtl else "R"
    enough = len(words) - 1 if joined else len(words) / 2
    return rtl != (bool(words) and words[0] == other and words.count(other) > enough)


def runs(text: str, rtl: bool) -> list[tuple[str, str]]:
    """(direction, text) pieces, in the order they are read."""
    base = "R" if rtl else "L"
    kinds, last = [], base
    for c in text:
        k = _kind(c)
        if k == "N":  # a number reads left to right, and belongs to a Latin word before it
            k = "L" if last == "L" else "n"
        elif k in "LR" and k != "-":
            last = k
        kinds.append(k)
    n, i = len(kinds), 0
    while i < n:  # what is between two pieces of one direction goes with them
        if kinds[i] != "-":
            i += 1
            continue
        j = i
        while j < n and kinds[j] == "-":
            j += 1
        before = kinds[i - 1] if i else base
        after = kinds[j] if j < n else base
        inside_number = before == after == "n" and j - i == 1 and text[i] in ".,:/-"
        side = {"n": "R"}
        a, b = side.get(before, before), side.get(after, after)
        kinds[i:j] = ["n" if inside_number else (a if a == b else base)] * (j - i)
        i = j
    for i, c in enumerate(text):  # C++ and C# keep their signs, 81% its percent sign
        if c in "+#%" and i and kinds[i - 1] in ("L", "n"):
            if text[i - 1].isalnum() or text[i - 1] in "+#%":
                kinds[i] = kinds[i - 1]
    for m in re.finditer(r"\d( ?/ ?)(?=\d)", text):  # 3.4 / 4.0 is one number
        kinds[m.start(1) : m.end(1)] = [kinds[m.start()]] * len(m[1])
    out: list[list[str]] = []
    for c, k in zip(text, kinds, strict=True):
        d = "L" if k == "n" else k
        tag = k
        if out and out[-1][2] == tag:
            out[-1][1] += c
        else:
            out.append([d, c, tag])
    return [(d, t) for d, t, _ in out]


def _arabic(text: str, gap: str) -> str:
    """Brackets and dashes come from the Latin font: some Arabic fonts have none."""
    out = []
    for i, part in enumerate(_SIGNS.split(text)):
        out.append(f"{{\\sg {_esc(part)}}}" if i % 2 else _esc(part).replace(" ", gap))
    return "{\\ar " + "".join(out) + "}"


def tex(
    text: str, rtl: bool, *, whole: bool = False, together: bool = False, joined: bool = False
) -> str:
    """One paragraph or line of typed text. `whole`: a phone number or address, never reordered.
    `together`: no line break inside it."""
    out = []
    # A real space character, so software that reads the PDF never has to guess where words end.
    gap = "\\Nb " if together else "\\Sp "
    text = " ".join(clean(text).split())
    own = reads_rtl(text, rtl, joined)
    pieces = runs(text, own)
    if whole and text and not _IS_AR.search(text):
        pieces = [("L", text)]
    for direction, part in pieces:
        core = part.strip()
        if not core:
            out.append(gap)
            continue
        if direction == "R":
            piece = _arabic(core, gap)
            piece = piece if own else f"\\beginR{piece}\\endR{{}}"
        else:
            piece = _esc(core).replace(" ", gap)
            piece = f"\\beginL {piece}\\endL{{}}" if own else piece
        out.append((gap if part[0] == " " else "") + piece + (gap if part[-1] == " " else ""))
    line = "".join(out)
    if own == rtl:
        return line
    return f"\\beginR{line}\\endR{{}}" if own else f"\\beginL {line}\\endL{{}}"
