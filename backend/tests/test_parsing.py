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


# ------------------------------------------------------------------ Arabic reading order


@pytest.mark.parametrize(
    ("on_the_page", "read"),
    [
        ("يوانشلا دومحم ةراس", "سارة محمود الشناوي"),
        ("2025 - 2021 ،يروف ةكرش", "شركة فوري، 2021 - 2025"),
        ("FastAPI و Python تامدخ", "خدمات Python و FastAPI"),
        ("12/03/1995 :خيرات", "تاريخ: 12/03/1995"),
        ("sara.e@example.com :ديرب", "بريد: sara.e@example.com"),
        ("React Native و Node.js", "Node.js و React Native"),
        ("4567 123 100 20+ :فتاهلا", "الهاتف: +20 100 123 4567"),
        ("ةسدنهم (Python)", "(Python) مهندسة"),
        ("Backend engineer, Cairo", "Backend engineer, Cairo"),
    ],
)
def test_right_to_left_lines_are_put_back_in_reading_order(on_the_page, read):
    assert parsing.reading_order(on_the_page) == read


@pytest.mark.parametrize("on_the_page", ["%81 ةبسنب", "81% ةبسنب"])
def test_a_percent_sign_stays_after_its_number(on_the_page):
    """Browsers put the sign on the left of the number, and other programs on the right."""
    assert parsing.reading_order(on_the_page) == "بنسبة 81%"


def test_vowel_marks_belong_to_the_letter_they_sit_on():
    """In a PDF a mark is a character of its own, drawn over the letter: read from left to right
    it lands beside the wrong one."""

    def char(text, x0, x1):
        return {"text": text, "x0": x0, "x1": x1, "top": 10.0, "bottom": 20.0}

    # مدرّب, from left to right as it sits on the page, and the shadda drawn over the reh.
    chars = [char("ب", 0, 5), char("ر", 5, 9), char("د", 9, 13), char("م", 13, 18)]
    mark, other_line = char("\u0651", 6, 8), {**char("ن", 5, 9), "top": 40.0, "bottom": 50.0}
    parsing.join_marks([*chars, other_line, mark])
    assert "".join(c["text"] for c in chars)[::-1] == "مدرّب"
    assert mark["text"] == "" and other_line["text"] == "ن"


def test_an_alef_without_a_width_stays_after_its_lam():
    alef = {"text": "ا", "x0": 5.0, "x1": 5.0, "top": 10.0, "bottom": 20.0}
    lam = {"text": "ل", "x0": 5.0, "x1": 9.0, "top": 10.0, "bottom": 20.0}
    parsing.join_marks([lam, alef])
    assert alef["x0"] < lam["x0"]


def test_text_taken_from_an_arabic_pdf_reads_correctly():
    """What a PDF made by a browser really gives us: joined letter shapes, right to left."""
    raw = (
        "2025 - 2021 \u060c\u064a\u0631\u0648\ufed3 \ufe94\ufedb\u0631\ufeb7 "
        "\ufe94\ufeb3\u062f\ufee7\ufbad\ufee3\n"
        "12/03/1995 :\u062f\ufefc\ufbfe\ufee3\ufedf\u0627 \ufea6\ufbfe\u0631\ufe8e\ufe97\n"
        "sara.elshenawy@example.com :\ufef2\ufee7\u0648\u0631\ufe97\ufedb\ufedf\ufef9\u0627 "
        "\u062f\ufbfe\u0631\ufe91\ufedf\u0627"
    )
    assert parsing.normalise(parsing.in_reading_order(raw)) == (
        "مهندسة شركة فوري، 2021 - 2025\n"
        "تاريخ الميلاد: 12/03/1995\n"
        "البريد الإلكتروني: sara.elshenawy@example.com"
    )


def test_an_english_cv_with_a_few_arabic_words_keeps_its_order():
    raw = "Omar Khaled\nBackend engineer, Cairo\nLanguages: (ةيبرع ةغل) Arabic, English\nSkills"
    assert parsing.in_reading_order(raw) == raw.replace("ةيبرع ةغل", "لغة عربية")


def test_text_without_arabic_is_untouched():
    raw = "Jane Doe\nEngineer (2019 - 2021)"
    assert parsing.in_reading_order(raw) is raw


def test_arabic_headings_split_the_cv_into_sections():
    text = "سارة محمود\nالخبرات\nمهندسة برمجيات\nالمهارات:\nPython\nالتعليم\nبكالوريوس"
    assert [c.section for c in parsing.chunk(text)] == [
        "contact",
        "experience",
        "skills",
        "education",
    ]
