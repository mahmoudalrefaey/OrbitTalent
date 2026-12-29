"""Private details are removed from a CV before any AI sees it (app/services/privacy.py)."""

import time

import pytest

from app.services import parsing, privacy
from tests.privacy_samples import SAMPLES

by_id = pytest.mark.parametrize("s", SAMPLES, ids=lambda s: s.id)


def leaks(text: str, hidden: tuple[str, ...]) -> list[str]:
    return [h for h in hidden if h.casefold() in text.casefold()]


@by_id
def test_no_private_detail_survives_in_the_whole_cv(s):
    out = privacy.Redactor(s.text, s.filename).text(s.text)
    assert leaks(out, s.hidden) == [], out


@by_id
def test_what_matching_needs_is_kept(s):
    out = privacy.Redactor(s.text, s.filename).text(s.text)
    assert [k for k in s.kept if k not in out] == [], out


@by_id
def test_no_private_detail_survives_in_the_chunks_sent_for_embedding(s):
    chunks = [c.text for c in parsing.chunk(s.text)]
    out = privacy.Redactor(s.text, s.filename).parts(chunks)
    assert len(out) == len(chunks)
    assert leaks("\n".join(out), s.hidden) == [], out


def test_long_references_stay_hidden_when_split_over_several_chunks():
    people = [f"Tamer Lotfy {i}, Director of Something Long at Company {i}" for i in range(60)]
    cv = "\n".join(["Mona Saad", "mona@example.com", "References", *people])
    chunks = [c.text for c in parsing.chunk(cv)]
    assert len(chunks) > 3
    assert "Tamer" not in "\n".join(privacy.Redactor(cv).parts(chunks))


def test_labels_say_what_was_hidden():
    out = privacy.Redactor(SAMPLES[0].text).text(SAMPLES[0].text)
    for label in ("[name]", "[email]", "[phone]", "[link]", "[references]"):
        assert label in out


def test_a_cv_without_private_details_is_left_alone():
    cv = (
        "Summary\nBackend engineer with 6 years of Python.\nExperience\n"
        "Senior Engineer, Acme GmbH, 2021-2025\nReference architecture for 3 regions on AWS.\n"
        "Raised pass rate from 60 to 95; budget 25000 - 30000 EUR; ISO 27001 audit.\n"
        "Address customer issues within 24 hours. Engineer @ Booking.com."
    )
    assert privacy.Redactor(cv).text(cv) == cv


@pytest.mark.parametrize(
    "written",
    [
        "+20 100 123 4567",
        "(+20) 1001234567",
        "0020-100-123-4567",
        "01001234567",
        "010 0123 4567",
        "+971.50.123.4567",
        "tel: 2273 4567",
        "06 12 34 56 78",
        "٠١٠٠١٢٣٤٥٦٧",
    ],
)
def test_phone_numbers_however_they_are_written(written):
    cv = f"Mona Saad\nData Engineer\n{written}\nSkills\nPython"
    out = privacy.Redactor(cv).text(cv)
    assert "[phone]" in out and not any(ch.isdigit() for ch in out)


@pytest.mark.parametrize(
    "written",
    ["2019 - 2021", "01/2019 – 03/2021", "2015, 2017, 2019", "10 000 000 users", "v10.20.30.40"],
)
def test_dates_and_figures_are_not_mistaken_for_phone_numbers(written):
    cv = f"Mona Saad\nExperience\nEngineer, Acme, {written}"
    assert written in privacy.Redactor(cv).text(cv)


@pytest.mark.parametrize(
    "written",
    ["mona.saad@example.com", "mona.saad (at) example.com", "MONA.SAAD@EXAMPLE.COM"],
)
def test_email_addresses_however_they_are_written(written):
    cv = f"Mona Saad\nData Engineer\n{written}\nSkills\nPython"
    out = privacy.Redactor(cv).text(cv)
    assert "[email]" in out and "saad" not in out.casefold() and "example" not in out.casefold()


def test_a_profile_address_broken_over_two_lines():
    cv = "Mona Saad\nlinkedin.com/in/mona-\nsaad-77ab12\nSkills\nPython"
    out = privacy.Redactor(cv).text(cv)
    assert "77ab12" not in out and "Python" in out


def test_a_short_piece_of_text_is_cleaned_with_the_names_from_the_cv():
    r = privacy.Redactor(SAMPLES[0].text)
    out = r.fragment("Ask Nadia to add AWS to nadia.mansour91@gmail.com, 2019 - 2021")
    assert out == "Ask [name] to add AWS to [email], 2019 - 2021"


def test_old_arabic_cvs_that_were_stored_backwards_are_cleaned_too():
    s = next(s for s in SAMPLES if s.id == "arabic")
    stored = "\n".join(parsing.reading_order(ln) for ln in s.text.split("\n"))  # its own inverse
    assert "ةراس" in stored
    out = privacy.Redactor(stored).text(stored)
    assert leaks(out, s.hidden) == [], out
    assert leaks(out, tuple(h[::-1] for h in s.hidden)) == [], out


@pytest.mark.parametrize(
    "piece",
    [
        "a",
        "a.",
        "a-",
        "1",
        "1 ",
        "born ",
        "age: ",
        "@",
        "a@",
        "Jane ",
        "12 A ",
        "/",
        "سا",
        "x.com/",
        "nationality ",
        "Status: ",
        "(",
        "http://",
        "a.b@c.de ",
        "Aa Bb: ",
    ],
)
def test_a_hostile_file_cannot_make_cleaning_slow(piece):
    size = 20_000  # a pattern that slows down with length already takes a minute here
    text = "Mona Saad\nmona.saad@example.com\n" + (piece * size)[:size]
    started = time.perf_counter()
    privacy.Redactor(text).text(text)
    assert time.perf_counter() - started < 3


def test_labels_the_ai_repeats_are_turned_back_into_words():
    r = privacy.Redactor(SAMPLES[0].text)
    answer = {
        "summary": "[name] fits well.",
        "verdicts": [{"evidence": "Led by [name], the team moved 40 services", "met": "yes"}],
        "score": 95,
        "tips": ["Move [email] and [phone] to one line", "Keep it"],
    }
    assert r.readable(answer) == {
        "summary": "Nadia Fathy Mansour fits well.",
        "verdicts": [
            {"evidence": "Led by Nadia Fathy Mansour, the team moved 40 services", "met": "yes"}
        ],
        "score": 95,
        "tips": ["Move email address and phone number to one line", "Keep it"],
    }


def test_complaints_about_the_labels_are_dropped():
    issues = [
        "Contact information contains private placeholder tags",
        "Uses [name] instead of a name",
        "The phone number is redacted",
        "No summary of achievements",
    ]
    assert privacy.real_issues(issues) == ["No summary of achievements"]
