"""The CV designs. Each is one column, read from top to bottom, and made from the same content:
its looks are in `<name>.tex`, what they share in `base.tex`. Everything a person typed goes
through `tex`, which escapes it."""

import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

from app.schemas.cv_maker import Colour, Content, DesignId, Entry, Section
from app.services.cv_maker.content import AR, EN, short
from app.services.cv_maker.text import tex

COLOURS: dict[Colour, str] = {
    "navy": "22308F",
    "black": "17171C",
    "coral": "B8391B",
    "green": "17654A",
    "plum": "7A2A5E",
}

_DEBIAN = "/usr/share/fonts"
# Folder, regular, bold, italic. From Debian's packages: see backend/Dockerfile.
_FONTS = {
    "libertine": (
        f"{_DEBIAN}/opentype/linux-libertine/",
        "LinLibertine_R.otf",
        "LinLibertine_RB.otf",
        "LinLibertine_RI.otf",
    ),
    "lato": (
        f"{_DEBIAN}/truetype/lato/",
        "Lato-Regular.ttf",
        "Lato-Bold.ttf",
        "Lato-Italic.ttf",
    ),
    "inter": (
        f"{_DEBIAN}/opentype/inter/",
        "Inter-Regular.otf",
        "Inter-SemiBold.otf",
        "Inter-Italic.otf",
    ),
    "notosans": (
        f"{_DEBIAN}/truetype/noto/",
        "NotoSans-Regular.ttf",
        "NotoSans-Bold.ttf",
        "NotoSans-Italic.ttf",
    ),
    "notoserif": (
        f"{_DEBIAN}/truetype/noto/",
        "NotoSerif-Regular.ttf",
        "NotoSerif-Bold.ttf",
        "NotoSerif-Italic.ttf",
    ),
    "naskh": (
        f"{_DEBIAN}/truetype/noto/",
        "NotoNaskhArabic-Regular.ttf",
        "NotoNaskhArabic-Bold.ttf",
        "NotoNaskhArabic-Regular.ttf",
    ),
    "vazir": (
        f"{_DEBIAN}/truetype/vazirmatn/",
        "Vazirmatn-Regular.ttf",
        "Vazirmatn-Bold.ttf",
        "Vazirmatn-Regular.ttf",
    ),
}

ANY = (
    "summary", "work", "education", "projects", "skills", "certificates", "courses", "languages",
    "award", "publication", "volunteering", "other", "personal",
)  # fmt: skip
TECH = (
    "summary", "skills", "projects", "work", "education", "certificates", "courses", "award",
    "publication", "languages", "volunteering", "other", "personal",
)  # fmt: skip
GRADUATE = (
    "summary", "education", "projects", "work", "skills", "courses", "certificates", "award",
    "volunteering", "publication", "other", "languages", "personal",
)  # fmt: skip


@dataclass(frozen=True)
class Design:
    latin: str
    arabic: str
    size: tuple[float, float]  # letters and line height, in points
    ar_scale: float = 1.0
    order: tuple[str, ...] = ANY
    margins: str = "top=17mm,bottom=16mm,left=19mm,right=19mm"


DESIGNS: dict[DesignId, Design] = {
    "modern": Design(
        "lato", "vazir", (10, 14.6), 0.95, margins="top=17mm,bottom=17mm,left=20mm,right=20mm"
    ),
    "classic": Design("libertine", "naskh", (11, 14.4), 0.95),
    "line": Design("inter", "vazir", (9.4, 14)),
    "tech": Design(
        "notosans",
        "vazir",
        (9.3, 13.4),
        order=TECH,
        margins="top=15mm,bottom=14mm,left=17mm,right=17mm",
    ),
    "graduate": Design("lato", "vazir", (10.2, 14.8), 0.95, order=GRADUATE),
    "executive": Design(
        "notoserif",
        "naskh",
        (9.6, 15.2),
        1.08,
        margins="top=21mm,bottom=20mm,left=25mm,right=25mm",
    ),
}

# Tried in order when a CV ends with a nearly empty page: (space between things, letter size).
TIGHTER = ((1, 1), (0.8, 0.975), (0.6, 0.95), (0.5, 0.93))


@lru_cache
def _file(name: str) -> str:
    return Path(__file__).with_name(f"{name}.tex").read_text(encoding="utf-8")


def _fonts(d: Design, accent: str) -> str:
    latin, arabic = _FONTS[d.latin], _FONTS[d.arabic]
    # Brackets and dashes inside Arabic; "script=arab" is what turns a bracket around.
    signs = latin if d.arabic == "naskh" else arabic
    out = []
    for colour, code in (
        ("ink", "17171C"),
        ("soft", "55555F"),
        ("accent", accent),
        ("white", "FFFFFF"),
    ):
        for name, (folder, regular, bold, italic), more in (
            ("la", latin, "Ligatures=NoCommon"),
            ("ar", arabic, f"Script=Arabic,Scale={d.ar_scale}"),
            ("sg", signs, "RawFeature={script=arab}"),
        ):
            out.append(
                f"\\expandafter\\newfontfamily\\csname {name}-{colour}\\endcsname"
                f"[Path={folder},Extension=,BoldFont={bold},ItalicFont={italic},"
                f"Color={code},{more}]{{{regular}}}"
            )
    return "\n".join(out)


def _link(url: str, shown: str, rtl: bool) -> str:
    text = tex(shown, rtl, whole=True)
    if not url:
        return text
    # Only plain address characters reach the PDF; the rest are percent-encoded.
    safe = quote(url, safe=":/?=&@+,;.-_#%").replace("~", "%7E")
    return f"\\Link{{{safe.replace('%', '\\pct ').replace('#', '\\hsh ')}}}{{{text}}}"


def _entry(e: Entry, rtl: bool) -> str:
    link = _link(e.link, short(e.link), rtl) if e.link else ""
    org = tex(e.org, rtl, joined=True)
    out = [f"\\Entry{{{tex(e.title, rtl)}}}{{{org}}}{{{tex(e.dates, rtl)}}}{{{link}}}"]
    command = "Para" if len(e.lines) == 1 else "Point"
    out += [f"\\vskip 1.5pt\\{command}{{{tex(ln, rtl)}}}" for ln in e.lines]
    return "\n".join(out)


def _one_line(e: Entry, rtl: bool, comma: str) -> str:
    """Certificates and awards: a line each."""
    org = f"{{\\C{{soft}}{comma}{tex(e.org, rtl, joined=True)}}}" if e.org else ""
    dates = f"\\C{{soft}}{tex(e.dates, rtl)}"
    return f"\\Side{{{{\\bfseries {tex(e.title, rtl)}}}{org}}}{{{dates}}}\\vskip 1.5pt"


def _section(s: Section, rtl: bool, comma: str) -> str:
    out = [f"\\Section{{{tex(s.title, rtl)}}}\\nobreak"]
    if s.text:
        out.append(f"\\{'Lead' if s.id == 'summary' else 'Para'}{{{tex(s.text, rtl)}}}")
    if s.words:
        between = "\\Dot " if s.id in ("skills", "personal") else comma
        words = between.join(tex(w, rtl, together=len(w) <= 32) for w in s.words)
        out.append(f"\\Para{{{words}}}")
    if all(not e.lines and not e.link for e in s.entries):
        out += [_one_line(e, rtl, comma) for e in s.entries]
    else:
        out.append("\\OpenEntries")
        out.append("\n\\Gap\n".join(_entry(e, rtl) for e in s.entries))
        out.append("\\CloseEntries")
    return "\n".join(out)


def document(design: DesignId, colour: Colour, c: Content, tight: int = 0) -> str:
    d, accent = DESIGNS[design], COLOURS[colour]
    gap, small = TIGHTER[tight]
    rtl = c.lang == "ar"
    comma = tex((AR if rtl else EN)["comma"].strip(), rtl) + "\\Sp "
    head = _file("base")
    for name, value in {
        "look": _file(design),
        "margins": d.margins,
        "fonts": _fonts(d, accent),
        "accent": accent,
        "rtl": "true" if rtl else "false",
        "size": str(max(d.size[0] * small, min(9, d.size[0]))),
        "lead": str(d.size[1] * small * (1.12 if rtl else 1)),
    }.items():
        head = head.replace(f"@@{name}@@", value)
    head = re.sub(
        r"\\vskip (\d+(?:\.\d+)?)pt", lambda m: f"\\vskip {float(m[1]) * gap:.2f}pt", head
    )
    contact = "\\Dot ".join(_link(x.link, x.text, rtl) for x in c.contact)
    by_id = {s.id: s for s in c.sections}
    body = [f"\\Header{{{tex(c.name, rtl)}}}{{{tex(c.headline, rtl)}}}{{{contact}}}"]
    body += [_section(by_id[sid], rtl, comma) for sid in d.order if sid in by_id]
    return "\n".join([head, *body, "\\end{document}", ""])
