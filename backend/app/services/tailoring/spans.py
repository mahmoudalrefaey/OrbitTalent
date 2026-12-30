"""Addressable text spans in a CV file, and in-place text replacement that keeps layout.

PDF (PyMuPDF): a unit is a paragraph inside a text block: the lines from one bullet (or the
block start) to the next. It is editable when its text uses one font, size and colour, and
the font can be reused (embedded, or a standard PDF font). Replacing redacts only the text
(graphics and images stay), then writes the new text into the same box with the same font,
size, colour and line spacing. A rewrite that doesn't fit the original box, needs a glyph
the font lacks, or would disturb other text is reported and not applied.

DOCX (python-docx): a unit is a paragraph whose runs share one formatting. The new text goes
into the first run and the others are emptied, so styles, fonts and layout stay as they are.
"""

import io
import logging
import re
import unicodedata
from dataclasses import asdict, dataclass, field
from typing import Literal

from app.core import glyphs
from app.services.parsing import is_heading

log = logging.getLogger(__name__)

BULLETS = set("•▪◦‣∙·–-*●○■□➢►✓→")
PDF_MAX_PAGES = 6

BASE14 = {
    "helvetica": "helv",
    "helvetica-bold": "hebo",
    "helvetica-oblique": "heit",
    "helvetica-boldoblique": "hebi",
    "times-roman": "tiro",
    "times-bold": "tibo",
    "times-italic": "tiit",
    "times-bolditalic": "tibi",
    "courier": "cour",
    "courier-bold": "cobo",
    "courier-oblique": "coit",
    "courier-boldoblique": "cobi",
}


@dataclass
class Unit:
    id: str
    kind: Literal["pdf", "docx"]
    text: str
    editable: bool
    why_not: str = ""
    max_chars: int = 0
    page: int = 0
    # PDF geometry/style
    prefix: str = ""
    rect: list[float] = field(default_factory=list)
    redact: list[list[float]] = field(default_factory=list)
    font: str = ""
    size: float = 0.0
    color: int = 0
    spacing: float = 0.0
    n_lines: int = 1

    def public(self) -> dict:
        return {
            k: v
            for k, v in asdict(self).items()
            if k in ("id", "text", "editable", "max_chars", "page")
        }


def norm(text: str) -> str:
    text = glyphs.readable(unicodedata.normalize("NFKC", text)).replace("\xa0", " ").replace("­", "")
    return re.sub(r"\s+", " ", text).strip()


# =========================================================================== PDF


def _font_key(name: str) -> str:
    name = name.split("+", 1)[-1].casefold()
    name = re.sub(r"[\s\-_,]", "", name)
    # Names for the regular weight ("Book" in DejaVu, Avenir, Gotham), then PostScript tags.
    for suffix in ("regular", "book", "normal", "mt", "ps", "roman"):
        if name.endswith(suffix) and len(name) > len(suffix) + 2:
            name = name[: -len(suffix)]
    return name


@dataclass
class _Font:
    alias: str
    obj: object
    buffer: bytes | None


def _resolve_font(doc, page, span_font: str) -> _Font | None:
    import pymupdf

    want = _font_key(span_font)
    base = BASE14.get(span_font.split("+", 1)[-1].casefold())
    for xref, _ext, _typ, basefont, _name, _enc, *_ in page.get_fonts(full=True):
        names = {_font_key(basefont)}
        try:
            _b, _e, _t, buf = doc.extract_font(xref)
        except Exception:
            buf = b""
        if buf:
            try:
                f = pymupdf.Font(fontbuffer=buf)
                names.add(_font_key(f.name))
            except Exception:  # an unreadable embedded font: treat it as unusable
                log.debug("skipping unreadable font xref %s", xref)
                continue
            if want in names:
                return _Font(alias=f"ot{xref}", obj=f, buffer=buf)
        elif base and want in names:
            return _Font(alias=base, obj=pymupdf.Font(base), buffer=None)
    if base:
        return _Font(alias=base, obj=pymupdf.Font(base), buffer=None)
    return None


def pdf_units(data: bytes) -> list[Unit]:
    import pymupdf

    units: list[Unit] = []
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        for pno in range(min(doc.page_count, PDF_MAX_PAGES)):
            page = doc[pno]
            blocks = page.get_text("dict")["blocks"]
            text_boxes = [b["bbox"] for b in blocks if b.get("type") == 0]
            # Content's right edge: the widest text, or a margin mirroring the left one.
            left = min((b[0] for b in text_boxes), default=0.0)
            right_margin = max(
                max((b[2] for b in text_boxes), default=page.rect.width),
                page.rect.width - left,
            )
            for bno, block in enumerate(blocks):
                if block.get("type") != 0:
                    continue
                groups: list[list[dict]] = []
                headings: set[int] = set()
                prev = ""
                for line in block["lines"]:
                    for s in line["spans"]:
                        s["text"] = glyphs.readable(s["text"], s["font"])
                    spans = [s for s in line["spans"] if s["text"].strip()]
                    if not spans:
                        continue
                    text = norm(" ".join(s["text"] for s in spans))
                    heading = is_heading(text)
                    # A new unit at a bullet, at a heading or the line after one, and where a
                    # sentence ended and the next line isn't indented under it (a job title
                    # after the last bullet, when the CV uses one font for everything).
                    new = (
                        not groups
                        or spans[0]["text"].strip()[:1] in BULLETS
                        or heading
                        or len(groups) - 1 in headings
                        or (
                            prev.endswith((".", "!", "?"))
                            and line["bbox"][0] <= groups[-1][0]["bbox"][0] + 1
                        )
                    )
                    if new:
                        groups.append([])
                        if heading:
                            headings.add(len(groups) - 1)
                    groups[-1].append({**line, "spans": spans})
                    prev = text
                for k, lines in enumerate(groups):
                    unit = _pdf_unit(
                        doc,
                        page,
                        pno,
                        bno,
                        k,
                        block,
                        lines,
                        _right_edge(block["bbox"], text_boxes, right_margin),
                        heading=k in headings,
                    )
                    units.append(unit)
    return units


def _right_edge(bbox, boxes, right_margin: float) -> float:
    """How far text in this block may extend: up to the nearest text block to its right on
    the same lines (two-column layouts), otherwise the page's right text margin."""
    x0, y0, x1, y1 = bbox
    limit = max(right_margin, x1)
    for bx0, by0, _bx1, by1 in boxes:
        overlaps = by0 < y1 - 1 and by1 > y0 + 1
        if overlaps and bx0 >= x1 - 1 and (bx0, by0) != (x0, y0):
            limit = min(limit, bx0 - 6)
    return max(limit, x1)


def _pdf_unit(doc, page, pno, bno, k, block, lines, right: float, *, heading: bool = False) -> Unit:
    uid = f"p{pno}b{bno}u{k}"
    prefix = ""
    text_spans = []
    redact = []
    for i, line in enumerate(lines):
        spans = list(line["spans"])
        if i == 0:
            first = spans[0]["text"]
            stripped = first.lstrip()
            if stripped[:1] in BULLETS:
                if stripped.strip() in BULLETS:
                    spans = spans[1:]  # a separate bullet span: left untouched
                else:
                    prefix = stripped[:1] + " "
        text_spans.extend(spans)
        redact.extend(list(s["bbox"]) for s in spans)
    text = norm(" ".join(s["text"] for s in text_spans))
    if prefix and text.startswith(prefix.strip()):
        text = norm(text[1:])
    unit = Unit(
        id=uid,
        kind="pdf",
        text=text,
        editable=False,
        page=pno,
        prefix=prefix,
        redact=redact,
        n_lines=len(lines),
    )
    if not text_spans or len(text) < 3:
        unit.why_not = "too short"
        return unit
    if heading:
        unit.why_not = "section heading"
        return unit
    if any(tuple(line["dir"]) != (1.0, 0.0) for line in lines):
        unit.why_not = "rotated text"
        return unit
    styles = {(s["font"], round(s["size"], 1), s["color"]) for s in text_spans}
    if len(styles) > 1:
        unit.why_not = "mixed formatting"
        return unit
    font, size, color = next(iter(styles))
    x0 = min(s["bbox"][0] for s in text_spans)
    y0 = min(line["bbox"][1] for line in lines)
    y1 = max(line["bbox"][3] for line in lines)
    x1 = right
    tops = [line["bbox"][1] for line in lines]
    spacing = (tops[-1] - tops[0]) / (len(tops) - 1) if len(tops) > 1 else size * 1.2
    unit.font, unit.size, unit.color, unit.spacing = font, size, color, spacing
    unit.rect = [x0, y0, x1, y1]
    resolved = _resolve_font(doc, page, font)
    if resolved is None:
        unit.why_not = "font not embedded"
        return unit
    try:
        width = resolved.obj.text_length(text, fontsize=size) or 1.0
    except Exception:
        width = len(text) * size * 0.5
    per_char = width / max(len(text), 1)
    unit.max_chars = max(int((x1 - x0) / per_char * len(lines) * 0.97), len(text))
    unit.editable = True
    return unit


@dataclass(frozen=True)
class Fit:
    ok: bool
    reason: str = ""
    lineheight: float = 0.0
    dy: float = 0.0  # vertical correction so the first line sits where the original did


def _words_outside(page, rect) -> list[str]:
    import pymupdf

    r = pymupdf.Rect(rect)
    return [w[4] for w in page.get_text("words") if not pymupdf.Rect(w[:4]).intersects(r)]


def _words_in(page, unit: Unit) -> list:
    """Words whose centre lies in the unit's box (a little taller, for font metrics), in
    reading order. Centres keep tightly spaced neighbouring lines out."""
    import pymupdf

    pad = unit.size * 0.5
    x0, y0, x1, y1 = unit.rect
    box = pymupdf.Rect(x0 - 1, y0 - pad, x1 + 1, y1 + pad)
    words = [
        w
        for w in page.get_text("words")
        if box.contains(pymupdf.Point((w[0] + w[2]) / 2, (w[1] + w[3]) / 2))
    ]
    return sorted(words, key=lambda w: (round(w[1]), w[0]))


def _apply_pdf_unit(
    doc, unit: Unit, new_text: str, lineheight: float, dy: float = 0.0
) -> str | None:
    """Apply one edit to an open document. Returns an error message, or None."""
    import pymupdf

    page = doc[unit.page]
    font = _resolve_font(doc, page, unit.font)
    if font is None:
        return "the CV's font isn't embedded, so it can't be reused"
    full = glyphs.writable(unit.prefix + new_text, unit.font, font.obj.has_glyph)
    missing = sorted({ch for ch in full if not ch.isspace() and not font.obj.has_glyph(ord(ch))})
    if missing:
        return f"the CV's font has no character for {''.join(missing[:5])}"
    for r in unit.redact:
        rr = pymupdf.Rect(r)
        pad = rr.height * 0.15  # stay inside the line so neighbours are never touched
        page.add_redact_annot(pymupdf.Rect(rr.x0, rr.y0 + pad, rr.x1, rr.y1 - pad), fill=False)
    page.apply_redactions(images=0, graphics=0, text=0)  # remove text only
    if font.buffer:
        page.insert_font(fontname=font.alias, fontbuffer=font.buffer)
    desc = abs(getattr(font.obj, "descender", 0.25))
    x0, y0, x1, _ = unit.rect
    box = pymupdf.Rect(
        x0, y0 + dy, x1, y0 + dy + unit.spacing * unit.n_lines + desc * unit.size + 1
    )
    rc = page.insert_textbox(
        box,
        full,
        fontname=font.alias,
        fontsize=unit.size,
        color=pymupdf.sRGB_to_pdf(unit.color),
        lineheight=lineheight,
    )
    if rc < 0:
        return "the new text doesn't fit in the original space"
    return None


def check_pdf_fit(data: bytes, unit: Unit, new_text: str) -> Fit:
    """Dry run on a copy: does the edit apply cleanly, at the same position and with the same
    line spacing? Font metrics differ, so position and spacing are measured and corrected."""
    import pymupdf

    lh = unit.spacing / unit.size if unit.size else 1.2
    dy = 0.0
    for _ in range(3):
        with pymupdf.open(stream=data, filetype="pdf") as doc:
            page = doc[unit.page]
            before = _words_outside(page, unit.rect)
            err = _apply_pdf_unit(doc, unit, new_text, lh, dy)
            if err:
                return Fit(False, err)
            mine = _words_in(page, unit)
            shown = [glyphs.readable(w[4], unit.font) for w in mine]
            if shown != norm(unit.prefix + new_text).split():
                return Fit(False, "the CV's font can't show this text correctly")
            if _words_outside(page, unit.rect) != before:
                return Fit(False, "changing it would disturb nearby text")
            tops = sorted({round(w[1], 2) for w in mine})
        off = unit.rect[1] - tops[0]
        spacing_ok = True
        if len(tops) >= 2 and unit.n_lines >= 2:
            measured = (tops[-1] - tops[0]) / (len(tops) - 1)
            if abs(measured - unit.spacing) > 0.3:
                lh = lh * unit.spacing / measured
                spacing_ok = False
        if abs(off) <= 0.3 and spacing_ok:
            return Fit(True, lineheight=lh, dy=dy)
        dy += off
    return Fit(True, lineheight=lh, dy=dy)


def apply_pdf(
    data: bytes, units: dict[str, Unit], edits: dict[str, tuple[str, float, float]]
) -> bytes:
    """Apply already-checked edits {unit_id: (new_text, lineheight, dy)}."""
    import pymupdf

    with pymupdf.open(stream=data, filetype="pdf") as doc:
        for uid, (new_text, lh, dy) in edits.items():
            err = _apply_pdf_unit(doc, units[uid], new_text, lh, dy)
            if err:
                raise ValueError(f"{uid}: {err}")
        return doc.tobytes(garbage=3, deflate=True)


def render_pages(pdf: bytes, *, dpi: int = 110, max_pages: int = PDF_MAX_PAGES):
    """[(png bytes, width pt, height pt)] for preview."""
    import pymupdf

    out = []
    with pymupdf.open(stream=pdf, filetype="pdf") as doc:
        for pno in range(min(doc.page_count, max_pages)):
            page = doc[pno]
            out.append((page.get_pixmap(dpi=dpi).tobytes("png"), page.rect.width, page.rect.height))
    return out


def page_count(pdf: bytes) -> int:
    import pymupdf

    with pymupdf.open(stream=pdf, filetype="pdf") as doc:
        return min(doc.page_count, PDF_MAX_PAGES)


def render_page(pdf: bytes, n: int, *, dpi: int = 110) -> bytes:
    import pymupdf

    with pymupdf.open(stream=pdf, filetype="pdf") as doc:
        if not 0 <= n < min(doc.page_count, PDF_MAX_PAGES):
            raise IndexError(n)
        return doc[n].get_pixmap(dpi=dpi).tobytes("png")


def page_sizes(pdf: bytes) -> list[tuple[float, float]]:
    import pymupdf

    with pymupdf.open(stream=pdf, filetype="pdf") as doc:
        return [
            (doc[i].rect.width, doc[i].rect.height)
            for i in range(min(doc.page_count, PDF_MAX_PAGES))
        ]


def find_rects(pdf: bytes, needles: dict[str, str]) -> dict[str, list[dict]]:
    """Locate texts in a PDF (for highlighting a DOCX converted to PDF)."""
    import pymupdf

    found: dict[str, list[dict]] = {}
    with pymupdf.open(stream=pdf, filetype="pdf") as doc:
        for key, text in needles.items():
            probe = norm(text)[:60]
            for pno in range(min(doc.page_count, PDF_MAX_PAGES)):
                rects = doc[pno].search_for(probe) if probe else []
                if rects:
                    found[key] = [{"page": pno, "rect": [r.x0, r.y0, r.x1, r.y1]} for r in rects]
                    break
    return found


# =========================================================================== DOCX

_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
_MC_FALLBACK = "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback"
_COMPLEX = {f"{_W}{t}" for t in ("hyperlink", "fldSimple", "sdt", "ins", "del", "smartTag")}
_RUN_COMPLEX = {
    f"{_W}{t}"
    for t in (
        "tab",
        "br",
        "cr",
        "drawing",
        "pict",
        "object",
        "fldChar",
        "instrText",
        "footnoteReference",
        "sym",
    )
}


def _docx_paragraphs(document) -> list:
    out = []

    def walk(el):
        for child in el:
            if child.tag == _MC_FALLBACK:
                continue
            if child.tag == f"{_W}p":
                out.append(child)
            walk(child)

    walk(document.element.body)
    return out


def _text_runs(p) -> list:
    return [r for r in p.findall(f"{_W}r") if r.find(f"{_W}t") is not None]


def _paragraph_unit(i: int, p) -> Unit:
    from lxml import etree

    runs = _text_runs(p)
    text = norm("".join(t.text or "" for r in runs for t in r.findall(f"{_W}t")))
    unit = Unit(id=f"d{i}", kind="docx", text=text, editable=False)
    if len(text) < 3:
        unit.why_not = "too short"
    elif is_heading(text):
        unit.why_not = "section heading"
    elif any(c.tag in _COMPLEX for c in p):
        unit.why_not = "contains links or tracked changes"
    elif any(c.tag in _RUN_COMPLEX for r in runs for c in r):
        unit.why_not = "contains tabs, breaks or fields"
    else:
        props = {
            etree.tostring(r.find(f"{_W}rPr")) if r.find(f"{_W}rPr") is not None else b""
            for r in runs
        }
        if len(props) > 1:
            unit.why_not = "mixed formatting"
        else:
            unit.editable = True
            unit.max_chars = int(len(text) * 1.15) + 5
    return unit


def docx_units(data: bytes) -> list[Unit]:
    import docx

    document = docx.Document(io.BytesIO(data))
    return [_paragraph_unit(i, p) for i, p in enumerate(_docx_paragraphs(document))]


def apply_docx(data: bytes, edits: dict[str, str]) -> bytes:
    import docx

    document = docx.Document(io.BytesIO(data))
    paragraphs = _docx_paragraphs(document)
    for uid, new_text in edits.items():
        p = paragraphs[int(uid[1:])]
        runs = _text_runs(p)
        first = True
        for r in runs:
            for t in r.findall(f"{_W}t"):
                if first:
                    t.text = new_text
                    t.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
                    first = False
                else:
                    t.text = ""
    buf = io.BytesIO()
    document.save(buf)
    return buf.getvalue()


def units_for(data: bytes, kind: str) -> list[Unit]:
    return pdf_units(data) if kind == "pdf" else docx_units(data)
