import io
import os

import docx
import pymupdf
import pytest

from app.services.tailoring import guardrail
from app.services.tailoring.spans import (
    _font_key,
    apply_docx,
    apply_pdf,
    check_pdf_fit,
    docx_units,
    norm,
    pdf_units,
)

ARIAL = "C:/Windows/Fonts/arial.ttf"
DEJAVU = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
TTF = next((p for p in (ARIAL, DEJAVU) if os.path.exists(p)), None)


def cv_pdf(fontfile: str | None = None) -> bytes:
    doc = pymupdf.open()
    page = doc.new_page()
    kw = {"fontname": "F1", "fontfile": fontfile} if fontfile else {}
    page.insert_text((72, 72), "Jane Doe", fontsize=18, **kw)
    page.insert_text(
        (72, 110),
        "Backend engineer building APIs for fintech teams.",
        fontsize=11,
        color=(0.1, 0.1, 0.4),
        **kw,
    )
    page.insert_text(
        (72, 150), "Built Python services for payments and reporting", fontsize=11, **kw
    )
    page.insert_text((72, 166), "used by the finance team every day.", fontsize=11, **kw)
    page.draw_rect(pymupdf.Rect(60, 95, 540, 120), color=(0.8, 0, 0))
    data = doc.tobytes()
    doc.close()
    return data


def _unit(units, startswith):
    return next(u for u in units if u.text.startswith(startswith))


@pytest.mark.parametrize("fontfile", [None, TTF], ids=["base14", "embedded-ttf"])
def test_pdf_edit_in_place_keeps_layout(fontfile):
    if fontfile is None and "embedded" in os.environ.get("PYTEST_CURRENT_TEST", ""):
        pytest.skip("no TrueType font on this machine")
    data = cv_pdf(fontfile)
    units = {u.id: u for u in pdf_units(data)}
    summary = _unit(units.values(), "Backend engineer")
    assert summary.editable and summary.max_chars >= len(summary.text)
    new = "Backend engineer building payment APIs for fintech."
    fit = check_pdf_fit(data, summary, new)
    assert fit.ok, fit.reason
    out = apply_pdf(data, units, {summary.id: (new, fit.lineheight, fit.dy)})
    with pymupdf.open(stream=out, filetype="pdf") as doc:
        page = doc[0]
        text = norm(page.get_text())
        assert new in text and "Jane Doe" in text
        assert "Built Python services" in text  # neighbours untouched
        assert len(page.get_drawings()) == 1  # graphics kept
        spans = [
            s
            for b in page.get_text("dict")["blocks"]
            for line in b["lines"]
            for s in line["spans"]
            if s["text"].startswith("Backend")
        ]
        assert round(spans[0]["size"], 1) == summary.size and spans[0]["color"] == summary.color
        assert abs(spans[0]["bbox"][1] - summary.rect[1]) < 1.0  # same position


def test_pdf_too_long_is_refused():
    data = cv_pdf()
    u = _unit(pdf_units(data), "Backend engineer")
    fit = check_pdf_fit(data, u, "Backend engineer " * 12)
    assert not fit.ok and "doesn't fit" in fit.reason


@pytest.mark.skipif(TTF is None, reason="no TrueType font on this machine")
def test_pdf_missing_glyph_is_refused():
    data = cv_pdf(TTF)
    u = _unit(pdf_units(data), "Backend engineer")
    fit = check_pdf_fit(data, u, "Backend engineer \u6f22 APIs")  # CJK: not in Arial or DejaVu
    assert not fit.ok and "no character" in fit.reason


def test_docx_units_and_in_place_replace():
    d = docx.Document()
    p = d.add_paragraph()
    r = p.add_run("Built Python services for payments.")
    r.bold = True
    r.font.size = docx.shared.Pt(13)
    mixed = d.add_paragraph()
    mixed.add_run("Skills: ").bold = True
    mixed.add_run("Python, SQL")
    buf = io.BytesIO()
    d.save(buf)
    units = docx_units(buf.getvalue())
    first, second = units[0], units[1]
    assert first.editable and not second.editable and second.why_not == "mixed formatting"
    out = apply_docx(buf.getvalue(), {first.id: "Built Python payment services."})
    p2 = docx.Document(io.BytesIO(out)).paragraphs[0]
    assert p2.text == "Built Python payment services."
    assert p2.runs[0].bold and p2.runs[0].font.size == docx.shared.Pt(13)


SOURCE = "Senior Engineer, Acme GmbH, 2021-2025. Built Python APIs handling 2M requests a day."


@pytest.mark.parametrize(
    ("new", "expect"),
    [
        ("Built Python APIs serving 2M daily requests at Acme GmbH.", []),
        ("Built Python APIs handling 5M requests a day.", ["numbers"]),
        ("Built Python APIs at Google handling 2M requests a day.", ["names"]),
        ("Built Python and Kubernetes APIs handling 2M requests a day.", ["skills"]),
        ("x" * 200, ["Too long"]),
    ],
)
def test_guardrail(new, expect):
    issues = guardrail.problems(SOURCE, new, max_chars=120, job_terms=["Python", "Kubernetes"])
    assert len(issues) == len(expect)
    for word, issue in zip(expect, issues, strict=True):
        assert word in issue


JD = "Globex is hiring a Senior Frontend Engineer. You bring React depth and frontend focus."


def test_guardrail_allows_job_words_written_in_lowercase():
    # Reported case: "Frontend" isn't a name; the job ad uses "frontend" as an ordinary word.
    issues = guardrail.problems(
        "Full-stack developer, 4 years, mostly Vue and Python.",
        "Full-stack developer with Frontend focus, 4 years of Vue and Python.",
        max_chars=200,
        job_terms=[],
        job_text=JD,
    )
    assert issues == []


def test_guardrail_treats_hyphenated_cv_words_as_the_same_word():
    issues = guardrail.problems(
        "Built front-end dashboards in Vue.",
        "Built Vue dashboards for the Frontend team.",
        max_chars=200,
        job_terms=[],
    )
    assert issues == []


def test_guardrail_still_blocks_employers_named_only_in_the_job_ad():
    issues = guardrail.problems(
        "Built dashboards in Vue.",
        "Built dashboards in Vue for Globex.",
        max_chars=200,
        job_terms=[],
        job_text=JD,
    )
    assert len(issues) == 1 and "Globex" in issues[0]


@pytest.mark.parametrize(
    ("span_name", "font_name"),
    [
        ("DejaVuSans", "DejaVu Sans Book"),  # "Book" is DejaVu's regular weight
        ("AvenirNext-Book", "Avenir Next Book"),
        ("ArialMT", "Arial Regular"),
        ("TimesNewRomanPSMT", "Times New Roman Regular"),
        ("ABCDEF+Calibri", "Calibri"),
        ("Verdana", "Verdana Normal"),
    ],
)
def test_font_names_match_across_pdf_spellings(span_name, font_name):
    assert _font_key(span_name) == _font_key(font_name)


def test_font_weights_stay_distinct():
    assert _font_key("DejaVuSans-Bold") != _font_key("DejaVu Sans Book")


FLAT_CV = [  # every line in one font and size at one left edge, like many generated CVs
    "SUMMARY",
    "Full-stack developer, 4 years, mostly Vue and Python.",
    "EXPERIENCE",
    "Software Developer, Atlantico Systems (2021 - present)",
    "- Built Vue 3 dashboards and Django REST APIs.",
    "- Some React work on an internal admin tool.",
    "Junior Developer, WebFabrica (2020 - 2021)",
    "- Maintained jQuery and PHP websites.",
]


def test_pdf_units_split_headings_and_job_titles_from_text():
    doc = pymupdf.open()
    doc.new_page().insert_text((50, 60), "\n".join(FLAT_CV), fontsize=10.5)
    units = pdf_units(doc.tobytes())
    assert [u.text for u in units] == [norm(line.lstrip("- ")) for line in FLAT_CV]
    headings = [u for u in units if u.text in ("SUMMARY", "EXPERIENCE")]
    assert all(not u.editable and u.why_not == "section heading" for u in headings)
    assert all(u.editable for u in units if u not in headings)


def test_pdf_wrapped_bullet_stays_one_unit():
    doc = pymupdf.open()
    lines = [
        "- Built Vue 3 dashboards and Django REST APIs for the",
        "  operations and finance teams.",
    ]
    doc.new_page().insert_text((50, 60), "\n".join(lines), fontsize=10.5)
    (unit,) = pdf_units(doc.tobytes())
    assert unit.text.endswith("finance teams.") and unit.n_lines == 2


def test_docx_heading_paragraphs_are_not_editable():
    d = docx.Document()
    d.add_paragraph("SUMMARY")
    d.add_paragraph("Full-stack developer, 4 years.")
    buf = io.BytesIO()
    d.save(buf)
    heading, body = docx_units(buf.getvalue())
    assert not heading.editable and heading.why_not == "section heading"
    assert body.editable


def test_stale_edits_are_never_applied_to_a_different_part_of_the_cv():
    from app.models import CVDocument
    from app.services.coach import build_tailored

    d = docx.Document()
    d.add_paragraph("SUMMARY")
    d.add_paragraph("Full-stack developer, 4 years.")
    buf = io.BytesIO()
    d.save(buf)
    data = buf.getvalue()
    doc = CVDocument(kind="docx")
    # Saved when "d0" was the summary; it is now the heading.
    stale = {"span_id": "d0", "original": "SUMMARY Full-stack developer, 4 years.", "text": "X"}
    assert build_tailored(data, doc, [stale]) == data
    live = {"span_id": "d1", "original": "Full-stack developer, 4 years.", "text": "Developer."}
    out = docx.Document(io.BytesIO(build_tailored(data, doc, [stale, live])))
    assert [p.text for p in out.paragraphs] == ["SUMMARY", "Developer."]


@pytest.mark.parametrize(
    ("line", "new", "facts", "blocked"),
    [
        ("Backend Engineer, Nile Pay", "Senior Backend Engineer, Nile Pay", "", "Senior"),
        ("Backend Engineer, Nile Pay", "Lead Backend Engineer, Nile Pay", "", "Lead"),
        ("Sales, Nile Pay", "Sales Manager, Nile Pay", "", "Manager"),
        ("مهندس برمجيات", "كبير المهندسين", "", "كبير"),
        ("Backend Engineer", "Senior Backend Engineer", "Job: Senior Backend Engineer", None),
        ("Senior Engineer, Nile Pay", "Senior backend engineer, Nile Pay", "", None),
        ("Ran the team", "Lead the team that builds the API", "", None),
    ],
)
def test_guardrail_blocks_a_higher_rank_even_when_the_job_or_another_line_has_it(
    line, new, facts, blocked
):
    issues = guardrail.problems(
        line,
        new,
        max_chars=120,
        job_terms=[],
        cv_text=f"{line}\nReported to the senior sales manager. Builds the API for backend teams.",
        job_text="Senior backend engineer. We need a senior lead manager.",
        facts=facts,
    )
    if blocked:
        assert any("rank" in i and blocked in i for i in issues)
    else:
        assert issues == []
