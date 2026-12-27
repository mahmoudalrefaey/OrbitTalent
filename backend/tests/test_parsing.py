import pytest

from app.services import parsing
from tests.cvfiles import CV_LINES, make_docx, make_pdf, make_scanned_pdf, make_zip


def test_sniff_by_content_not_name():
    assert parsing.sniff(make_pdf()) == "pdf"
    assert parsing.sniff(make_docx()) == "docx"


@pytest.mark.parametrize(
    ("data", "message"),
    [
        (b"", "empty"),
        (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\0" * 600, "old Word .doc"),
        (b"\x89PNG\r\n\x1a\n" + b"\0" * 100, "Only PDF and DOCX"),
        (b"PK\x03\x04garbage", "damaged"),
        (make_zip({"hello.txt": b"hi"}), "Only PDF and DOCX"),  # a zip that isn't a DOCX
    ],
)
def test_sniff_rejects_with_a_helpful_message(data, message):
    with pytest.raises(parsing.UnsupportedFile, match=message):
        parsing.sniff(data)


def test_zip_bomb_is_refused_before_opening():
    bomb = make_zip(
        {
            "[Content_Types].xml": b"<x/>",
            "word/document.xml": b"<x/>",
            "word/media/pad.bin": b"\0" * (60 * 1024 * 1024),
        }
    )
    assert len(bomb) < 1024 * 1024
    with pytest.raises(parsing.UnsupportedFile, match="unusually large"):
        parsing.sniff(bomb)


def test_pdf_text_and_page_cap():
    ex = parsing.extract(make_pdf(pages=3), "pdf", max_pages=2)
    assert "FastAPI services" in ex.text
    assert ex.page_count == 3 and ex.truncated_pages
    assert ex.text.count("Jane Doe") == 2  # only the first two pages were read


def test_docx_reads_header_body_and_tables():
    ex = parsing.extract(
        make_docx(header="Jane Doe - +49 151 000000", table=True), "docx", max_pages=10
    )
    lines = ex.text.split("\n")
    assert lines[0] == "Jane Doe - +49 151 000000"  # header first
    assert "BSc Computer Science, TU Berlin, 2019" in lines
    assert "German, English" in lines


def test_scanned_pdf_has_no_readable_text():
    assert not parsing.has_readable_text(
        parsing.extract(make_scanned_pdf(), "pdf", max_pages=10).text
    )
    assert parsing.has_readable_text(parsing.extract(make_pdf(), "pdf", max_pages=10).text)


def test_damaged_pdf_is_unsupported():
    with pytest.raises(parsing.UnsupportedFile, match="couldn't open this PDF"):
        parsing.extract(b"%PDF-1.7\n garbage", "pdf", max_pages=10)


def test_normalise():
    assert parsing.normalise("ﬁle\x00  a\t b\n\n\n\nc ") == "file a b\n\nc"


def test_chunks_follow_sections():
    chunks = parsing.chunk("\n".join(CV_LINES))
    sections = [c.section for c in chunks]
    assert sections == ["contact", "summary", "experience", "education", "skills"]
    exp = next(c for c in chunks if c.section == "experience")
    assert exp.text.startswith("Experience\nSenior Engineer")
    assert [c.position for c in chunks] == list(range(len(chunks)))


def test_heading_variants_and_long_sections():
    text = "WORK EXPERIENCE:\n" + "\n".join(f"Did thing number {i} " * 8 for i in range(40))
    text += "\nSkills & Tools\nPython"
    chunks = parsing.chunk(text, max_chars=500)
    assert {c.section for c in chunks} == {"experience", "skills"}
    assert all(len(c.text) <= 500 for c in chunks)
    assert len([c for c in chunks if c.section == "experience"]) > 1


def test_bare_heading_is_not_a_chunk():
    assert [c.section for c in parsing.chunk("Name\nSkills\nEducation\nBSc")] == [
        "contact",
        "education",
    ]


def test_excerpt_drops_a_leading_section_heading():
    from app.services.parsing import excerpt

    assert (
        excerpt("SUMMARY\nFull-stack developer, 4 years.", 280) == "Full-stack developer, 4 years."
    )
    assert excerpt("Work Experience:\nBuilt APIs.\nLed a team.", 9) == "Built API"
    assert excerpt("Built APIs.", 280) == "Built APIs."
    assert excerpt("SKILLS", 280) == "SKILLS"  # nothing else to show
