"""Builders for test CV files (generated, so no binary fixtures in the repo)."""

import io
import zipfile

import docx
import pymupdf

CV_LINES = [
    "Jane Doe",
    "jane@example.com | Berlin",
    "Summary",
    "Backend engineer with 6 years of Python and PostgreSQL experience building APIs.",
    "Experience",
    "Senior Engineer, Acme GmbH, 2021-2025",
    "Built FastAPI services handling 2M requests a day; led migration to Kubernetes.",
    "Engineer, Beta AG, 2019-2021",
    "Maintained Django apps and wrote data pipelines in Python.",
    "Education",
    "BSc Computer Science, TU Berlin, 2019",
    "Skills",
    "Python, FastAPI, PostgreSQL, Docker, Kubernetes, AWS",
]


def make_pdf(lines: list[str] = CV_LINES, *, pages: int = 1) -> bytes:
    doc = pymupdf.open()
    for _ in range(pages):
        page = doc.new_page()
        y = 72
        for line in lines:
            page.insert_text((72, y), line, fontsize=11)
            y += 18
    data = doc.tobytes()
    doc.close()
    return data


def make_scanned_pdf(lines: list[str] = CV_LINES) -> bytes:
    """A PDF whose page is only an image of text, like a scan."""
    text_pdf = pymupdf.open(stream=make_pdf(lines), filetype="pdf")
    pix = text_pdf[0].get_pixmap(dpi=110)
    out = pymupdf.open()
    page = out.new_page()
    page.insert_image(page.rect, stream=pix.tobytes("png"))
    data = out.tobytes()
    out.close()
    text_pdf.close()
    return data


def make_docx(
    lines: list[str] = CV_LINES, *, header: str | None = None, table: bool = False
) -> bytes:
    d = docx.Document()
    if header:
        d.sections[0].header.paragraphs[0].text = header
    for line in lines:
        d.add_paragraph(line)
    if table:
        t = d.add_table(rows=1, cols=2)
        t.cell(0, 0).text = "Languages"
        t.cell(0, 1).text = "German, English"
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


def make_zip(files: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, data in files.items():
            zf.writestr(name, data)
    return buf.getvalue()
