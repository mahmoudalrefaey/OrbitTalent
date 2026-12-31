"""CV file checks, text extraction and section-aware chunking.

Every file is untrusted. The type is decided from its bytes, never from the filename or the
browser's Content-Type, and DOCX archives are checked for zip bombs before they are opened.
"""

import io
import re
import unicodedata
import zipfile
from dataclasses import dataclass
from typing import Literal

from app.core import glyphs

DocKind = Literal["pdf", "docx"]

OLE_MAGIC = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"  # legacy .doc, also password-protected .docx
ZIP_MAGIC = b"PK\x03\x04"

# DOCX archive limits (a real CV is well under these).
ZIP_MAX_ENTRIES = 2000
ZIP_MAX_UNCOMPRESSED = 50 * 1024 * 1024
ZIP_MAX_RATIO = 200

MAX_TEXT_CHARS = 100_000
# Below this many letters/digits a file is treated as "no readable text" (e.g. a scan).
MIN_TEXT_CHARS = 200

CHUNK_MAX_CHARS = 1000
MAX_CHUNKS = 80


class UnsupportedFile(ValueError):
    """The file can't be used. The message is safe to show to the user."""


@dataclass(frozen=True)
class Extracted:
    text: str
    page_count: int | None
    truncated_pages: bool = False


@dataclass(frozen=True)
class Chunk:
    position: int
    section: str
    text: str


def sniff(data: bytes) -> DocKind:
    """Decide the file type from its bytes. Raises UnsupportedFile with a helpful message."""
    if not data:
        raise UnsupportedFile("The file is empty.")
    if b"%PDF-" in data[:1024]:
        return "pdf"
    if data.startswith(OLE_MAGIC):
        raise UnsupportedFile(
            "This looks like an old Word .doc file or a password-protected document. "
            "Save it as DOCX or PDF (without a password) and upload it again."
        )
    if data.startswith(ZIP_MAGIC):
        _check_docx_archive(data)
        return "docx"
    raise UnsupportedFile("Only PDF and DOCX files are supported.")


def _check_docx_archive(data: bytes) -> None:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            infos = zf.infolist()
    except zipfile.BadZipFile as exc:
        raise UnsupportedFile("This file is damaged and can't be opened.") from exc
    names = {i.filename for i in infos}
    if "word/document.xml" not in names or "[Content_Types].xml" not in names:
        raise UnsupportedFile("Only PDF and DOCX files are supported.")
    total = sum(i.file_size for i in infos)
    packed = sum(i.compress_size for i in infos) or 1
    if (
        len(infos) > ZIP_MAX_ENTRIES
        or total > ZIP_MAX_UNCOMPRESSED
        or total / packed > ZIP_MAX_RATIO
    ):
        raise UnsupportedFile("This DOCX file is unusually large inside and can't be processed.")


# --------------------------------------------------------------------------- extraction


def normalise(text: str) -> str:
    text = glyphs.readable(unicodedata.normalize("NFKC", text)).replace("\x00", "")
    text = re.sub(r"[^\S\n]+", " ", text)  # collapse spaces/tabs, keep newlines
    lines = [ln.strip() for ln in text.split("\n")]
    text = "\n".join(lines)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text[:MAX_TEXT_CHARS]


def has_readable_text(text: str) -> bool:
    return sum(ch.isalnum() for ch in text) >= MIN_TEXT_CHARS


def extract(data: bytes, kind: DocKind, *, max_pages: int) -> Extracted:
    return _extract_pdf(data, max_pages) if kind == "pdf" else _extract_docx(data)


def _extract_pdf(data: bytes, max_pages: int) -> Extracted:
    import pdfplumber

    try:
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            pages = pdf.pages
            total = len(pages)
            texts = []
            for page in pages[:max_pages]:
                for char in page.chars:  # what a private code means depends on its font
                    char["text"] = glyphs.readable(char["text"], char["fontname"])
                if join_marks(page.chars):
                    page = page.filter(lambda x: x.get("text") != "")
                texts.append(page.extract_text() or "")
    except Exception as exc:  # any parser failure on untrusted input means "unreadable file"
        raise UnsupportedFile(
            "We couldn't open this PDF. If it's password-protected, remove the password "
            "and upload it again."
        ) from exc
    return Extracted(
        text=normalise(in_reading_order("\n\n".join(texts))),
        page_count=total,
        truncated_pages=total > max_pages,
    )


# PDFs give each line's characters from left to right as they sit on the page, so Arabic
# comes out backwards. These put a line back in the order a person reads it.
_AR = r"\u0621-\u065f\u066e-\u06d3\u06fa-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufefc"
_ARABIC = re.compile(f"[{_AR}]")
_LATIN = re.compile(r"[A-Za-z]")
# Left-to-right pieces inside an Arabic line: Latin words (with what is between them), numbers.
_LTR_RUN = re.compile(
    rf"[^\W\d_{_AR}][^{_AR}]*[^\W_{_AR}][+#%]*|[^\W\d_{_AR}][+#]*|%?\d+(?:[.,:/\-]\d+)*"
)
_ARABIC_RUN = re.compile(rf"[{_AR}](?:[^A-Za-z\d\n()]*[{_AR}])?")
_MIRROR = str.maketrans("()[]{}<>«»", ")(][}{><»«")
# Shapes some fonts use for the Arabic letters yeh and heh.
_LETTER_SHAPES = str.maketrans(
    dict.fromkeys("\ufbfc\ufbfd\ufbfe\ufbff", "ي") | dict.fromkeys("\ufbaa\ufbab\ufbac\ufbad", "ه")
)


# Vowel marks, drawn over the letter before them.
_MARK = re.compile("[\u064b-\u065f\u0670]")


def join_marks(chars: list[dict]) -> bool:
    """Give each vowel mark to the letter it's drawn over, and leave the mark itself empty. It's
    put before the letter, because the line is turned around afterwards."""
    marks = [c for c in chars if _MARK.fullmatch(c["text"])]
    letters = [c for c in chars if _ARABIC.search(c["text"]) and not _MARK.fullmatch(c["text"])]
    for letter in letters:
        # Some fonts draw lam and alef as one shape and give the alef no width, so both start at
        # the same point. The alef is read second, so it belongs on the left.
        if letter["x1"] - letter["x0"] < 0.01:
            letter["x0"] -= 0.05
    for mark in marks:
        middle = (mark["x0"] + mark["x1"]) / 2
        near = [c for c in letters if abs(c["bottom"] - mark["bottom"]) < 4]
        if near:
            letter = min(near, key=lambda c: max(c["x0"] - middle, middle - c["x1"], 0))
            letter["text"] = mark["text"] + letter["text"]
            mark["text"] = ""
    return bool(marks)


def _flip(s: str) -> str:
    return s[::-1].translate(_MIRROR)


def reading_order(line: str, *, rtl: bool = True) -> str:
    """Turn one line from page order into reading order. Applying it twice gives it back."""
    if not _ARABIC.search(line):
        return line
    if rtl:
        return _LTR_RUN.sub(lambda m: _flip(m.group(0)), _flip(line))
    return _ARABIC_RUN.sub(lambda m: _flip(m.group(0)), line)


def in_reading_order(text: str) -> str:
    """Fix the order of Arabic text taken from a PDF. Must run before `normalise`, which
    splits joined letters such as lam-alef."""
    if not _ARABIC.search(text):
        return text
    lines = text.translate(_LETTER_SHAPES).split("\n")
    arabic = sum(bool(_ARABIC.search(ln)) for ln in lines)
    mostly_arabic = arabic >= 0.3 * sum(bool(ln.strip()) for ln in lines)
    return "\n".join(
        reading_order(ln, rtl=mostly_arabic or len(_ARABIC.findall(ln)) > len(_LATIN.findall(ln)))
        for ln in lines
    )


_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
_MC_FALLBACK = "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback"


def _walk(el, lines: list[str], buf: list[str]) -> None:
    """Collect text in document order. Each paragraph becomes one line; paragraphs inside
    tables and text boxes are included; the duplicate VML fallback copy of a text box is
    skipped."""
    for child in el:
        tag = child.tag
        if tag == _MC_FALLBACK:
            continue
        if tag == f"{_W}p":
            own: list[str] = []
            _walk(child, lines, own)
            lines.append("".join(own))
        elif tag == f"{_W}t":
            buf.append(child.text or "")
        elif tag == f"{_W}tab":
            buf.append(" ")
        elif tag in (f"{_W}br", f"{_W}cr"):
            buf.append("\n")
        else:
            _walk(child, lines, buf)


def _extract_docx(data: bytes) -> Extracted:
    import docx

    try:
        document = docx.Document(io.BytesIO(data))
        body: list[str] = []
        _walk(document.element.body, body, [])
        # Contact details often sit in the page header; collect headers/footers once each.
        extra_top: list[str] = []
        extra_bottom: list[str] = []
        seen: set[str] = set()
        for section in document.sections:
            for part, target in (
                (section.first_page_header, extra_top),
                (section.header, extra_top),
                (section.footer, extra_bottom),
            ):
                if part.is_linked_to_previous:
                    continue
                lines: list[str] = []
                _walk(part._element, lines, [])
                text = "\n".join(ln for ln in lines if ln.strip())
                if text and text not in seen:
                    seen.add(text)
                    target.append(text)
    except UnsupportedFile:
        raise
    except Exception as exc:  # any parser failure on untrusted input means "unreadable file"
        raise UnsupportedFile(
            "We couldn't read this DOCX file. Re-save it from Word or export it as PDF."
        ) from exc
    text = "\n".join([*extra_top, *body, *extra_bottom])
    return Extracted(text=normalise(text), page_count=None)


# --------------------------------------------------------------------------- chunking

_HEADINGS: dict[str, tuple[str, ...]] = {
    "summary": (
        "summary",
        "professional summary",
        "profile",
        "professional profile",
        "about me",
        "about",
        "objective",
        "career objective",
        "career summary",
        "personal statement",
        "الملخص",
        "ملخص",
        "نبذة",
        "نبذة عني",
        "نبذة شخصية",
        "الملف الشخصي",
        "الهدف",
        "الهدف الوظيفي",
    ),
    "experience": (
        "experience",
        "work experience",
        "professional experience",
        "employment",
        "employment history",
        "work history",
        "career history",
        "relevant experience",
        "experience history",
        "الخبرات",
        "الخبرة",
        "الخبرات العملية",
        "الخبرة العملية",
        "الخبرات المهنية",
        "الخبرة المهنية",
        "الخبرات السابقة",
    ),
    "education": (
        "education",
        "academic background",
        "education and training",
        "qualifications",
        "academic qualifications",
        "education history",
        "التعليم",
        "المؤهلات",
        "المؤهلات العلمية",
        "المؤهل العلمي",
        "المؤهلات الدراسية",
    ),
    "skills": (
        "skills",
        "technical skills",
        "core skills",
        "key skills",
        "core competencies",
        "competencies",
        "technologies",
        "tech stack",
        "tools",
        "skills and tools",
        "skills and abilities",
        "المهارات",
        "مهارات",
        "المهارات التقنية",
        "المهارات الفنية",
        "المهارات الشخصية",
    ),
    "projects": (
        "projects",
        "personal projects",
        "key projects",
        "selected projects",
        "المشاريع",
        "المشروعات",
    ),
    "certifications": (
        "certifications",
        "certificates",
        "licenses",
        "licenses and certifications",
        "certifications and licenses",
        "courses",
        "training",
        "الشهادات",
        "الدورات",
        "الدورات التدريبية",
        "الشهادات والدورات",
    ),
    "languages": (
        "languages",
        "اللغات",
    ),
    "other": (
        "awards",
        "honors",
        "honours",
        "achievements",
        "publications",
        "volunteer",
        "volunteering",
        "volunteer experience",
        "interests",
        "hobbies",
        "references",
        "activities",
        "memberships",
        "additional information",
        "الجوائز",
        "الأنشطة",
        "الهوايات",
        "العمل التطوعي",
        "المراجع",
    ),
}
_HEADING_LOOKUP = {name: key for key, names in _HEADINGS.items() for name in names}


def heading_key(line: str) -> str | None:
    if len(line) > 40:
        return None
    norm = line.strip().strip(":-–—•*#|").replace("&", " and ").casefold()
    norm = re.sub(r"\s+", " ", norm).strip()
    return _HEADING_LOOKUP.get(norm)


def is_heading(line: str) -> bool:
    """A section heading: a known section name, or a short ALL-CAPS line ("SUMMARY",
    "WORK HISTORY") with no digits or commas."""
    s = line.strip()
    if heading_key(s):
        return True
    letters = [c for c in s if c.isalpha()]
    return (
        bool(letters)
        and len(s) <= 40
        and len(s.split()) <= 4
        and all(c.isupper() for c in letters)
        and not any(c.isdigit() or c in ",.;" for c in s)
    )


def excerpt(text: str, limit: int) -> str:
    """A chunk's text for showing as a snippet or evidence: without its section heading."""
    lines = text.split("\n")
    while len(lines) > 1 and is_heading(lines[0]):
        lines.pop(0)
    return "\n".join(lines)[:limit]


def _split_long(line: str, limit: int) -> list[str]:
    out: list[str] = []
    while len(line) > limit:
        cut = line.rfind(" ", 0, limit)
        cut = cut if cut > limit // 2 else limit
        out.append(line[:cut].strip())
        line = line[cut:].strip()
    if line:
        out.append(line)
    return out


def chunk(text: str, *, max_chars: int = CHUNK_MAX_CHARS) -> list[Chunk]:
    """Split CV text into chunks that never cross a section heading."""
    sections: list[tuple[str, list[str]]] = [("contact", [])]
    for raw in text.split("\n"):
        line = raw.strip()
        if not line:
            continue
        key = heading_key(line)
        if key is not None:
            sections.append((key, [line]))
        else:
            sections[-1][1].extend(_split_long(line, max_chars))

    chunks: list[Chunk] = []
    for section, lines in sections:
        buf: list[str] = []
        size = 0
        for line in lines:
            if buf and size + len(line) + 1 > max_chars:
                chunks.append(Chunk(len(chunks), section, "\n".join(buf)))
                buf, size = [], 0
            buf.append(line)
            size += len(line) + 1
        # A heading alone carries no content worth indexing.
        if buf and not (len(buf) == 1 and heading_key(buf[0])):
            chunks.append(Chunk(len(chunks), section, "\n".join(buf)))
    return chunks[:MAX_CHUNKS]
