"""LaTeX to PDF, in its own folder: no commands, no files outside it, and a time limit."""

import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from app.schemas.cv_maker import Colour, Content, DesignId
from app.services.convert import Busy, one_at_a_time
from app.services.cv_maker.designs import TIGHTER, document

log = logging.getLogger(__name__)

# Real CVs take under a second, and one with 40 long jobs a few.
TIMEOUT_S = 20
# A last page with less than this on it is pulled back by closing the gaps a little.
NEARLY_EMPTY = 0.4


class CannotMake(RuntimeError):
    """The message is safe to show to the user."""


@dataclass(frozen=True)
class Result:
    pdf: bytes
    pages: int
    left_out: tuple[str, ...]  # characters none of the fonts can show


def xelatex() -> str | None:
    return shutil.which("xelatex")


def make(design: DesignId, colour: Colour, content: Content) -> Result:
    if xelatex() is None:
        raise CannotMake("CVs can't be made on this server.")
    try:
        with one_at_a_time():
            return _fitted(design, colour, content)
    except Busy as exc:
        raise CannotMake("A lot of CVs are being made right now. Try again in a minute.") from exc
    except subprocess.TimeoutExpired as exc:
        raise CannotMake(
            "Making this CV took too long. Switch off some parts, or try again in a minute."
        ) from exc
    except (subprocess.SubprocessError, OSError) as exc:
        log.warning("making a CV failed: %s", type(exc).__name__)
        raise CannotMake("We couldn't make your CV right now. Try again shortly.") from exc


def _fitted(design: DesignId, colour: Colour, content: Content) -> Result:
    first = _render(document(design, colour, content))
    if first.pages > 1 and _last_page_used(first.pdf) < NEARLY_EMPTY:
        for tight in range(1, len(TIGHTER)):
            again = _render(document(design, colour, content, tight))
            if again.pages < first.pages:
                return again
    return first


def _render(source: str) -> Result:
    exe = xelatex()
    assert exe is not None
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        (folder / "cv.tex").write_text(source, encoding="utf-8")
        env = {
            "PATH": os.environ["PATH"],
            "HOME": tmp,
            "TEXMFVAR": f"{tmp}/var",
            # Only files in this folder and LaTeX's own can be opened, whatever the source says.
            "openin_any": "p",
            "openout_any": "p",
            "max_print_line": "10000",
        }
        done = subprocess.run(  # noqa: S603 - fixed executable and arguments, no shell
            [
                exe,
                "-no-shell-escape",
                "-interaction=nonstopmode",
                "-halt-on-error",
                "cv.tex",
            ],
            cwd=tmp,
            env=env,
            capture_output=True,
            timeout=TIMEOUT_S,
        )
        notes = folder / "cv.log"
        said = notes.read_text(encoding="utf-8", errors="replace") if notes.exists() else ""
        if done.returncode:
            # The log quotes the CV, so only LaTeX's own error line is kept.
            error = re.search(r"^! (.{0,80})", said, re.M)
            log.error("LaTeX stopped: %s", error[1] if error else "no reason given")
            raise subprocess.SubprocessError
        pdf, pages = _name_letters((folder / "cv.pdf").read_bytes())
    missing = dict.fromkeys(re.findall(r"^Missing character: There is no (.) ", said, re.M))
    seen = (c for c in missing if unicodedata.category(c)[0] != "M")
    return Result(pdf, pages, tuple(seen))


def _last_page_used(pdf: bytes) -> float:
    import pymupdf

    with pymupdf.open(stream=pdf, filetype="pdf") as doc:
        page = doc[-1]
        height = page.rect.height
        ends = (b[3] for b in page.get_text("blocks"))
        return max((y for y in ends if y < height * 0.94), default=0) / height


# ---------------------------------------------------------------------------- letters

_CMAP = """/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CMapName /CV def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
{rows}endcmap
end
end
"""


@lru_cache
def _letters() -> dict[str, dict[str, str]]:
    """For each font, which letters each of its shapes stands for."""
    return json.loads(Path(__file__).with_name("letters.json").read_text(encoding="utf-8"))


def _descriptor(doc, xref: int) -> int | None:
    kids = doc.xref_get_key(xref, "DescendantFonts")[1]
    for _ in range(2):  # the list may be an object of its own
        found = re.search(r"(\d+) 0 R", kids)
        if found is None:
            return None
        kids = doc.xref_object(int(found[1]))
        if descriptor := re.search(r"/FontDescriptor (\d+) 0 R", kids):
            return int(descriptor[1])
    return None


def _name_letters(pdf: bytes) -> tuple[bytes, int]:
    """Arabic letters change shape as they join, and LaTeX doesn't say which letter each shape
    is. Without this, copying from the PDF, or reading it with CV software, gives wrong letters."""
    import pymupdf

    with pymupdf.open(stream=pdf, filetype="pdf") as doc:
        used: dict[str, set[int]] = {}
        for page in doc:
            for span in page.get_texttrace():
                shapes = used.setdefault(span["font"].split("+")[-1], set())
                shapes.update(c[1] for c in span["chars"])
        for xref in {f[0] for page in doc for f in page.get_fonts()}:
            # One stated height for every font, or readers put Arabic and Latin on two lines.
            if below := _descriptor(doc, xref):
                doc.xref_set_key(below, "Ascent", "900")
                doc.xref_set_key(below, "Descent", "-250")
            name = doc.xref_get_key(xref, "BaseFont")[1].split("+")[-1]
            name = name.lstrip("/").removesuffix("-Identity-H")
            table = _letters().get(name)
            if table is None:
                continue
            shapes = [g for g in sorted(used.get(name, ())) if str(g) in table]
            rows = ""
            for i in range(0, len(shapes), 100):
                block = [f"<{g:04X}> <{table[str(g)]}>\n" for g in shapes[i : i + 100]]
                rows += f"{len(block)} beginbfchar\n{''.join(block)}endbfchar\n"
            kind, value = doc.xref_get_key(xref, "ToUnicode")
            if kind == "xref":
                to = int(value.split()[0])
            else:
                to = doc.get_new_xref()
                doc.update_object(to, "<<>>")
                doc.xref_set_key(xref, "ToUnicode", f"{to} 0 R")
            doc.update_stream(to, _CMAP.replace("{rows}", rows).encode())
        return doc.tobytes(garbage=3, deflate=True), doc.page_count
