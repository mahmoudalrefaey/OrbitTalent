"""Profile basics read from CV text without AI, for CVs the cascade filters out early."""

from datetime import date

import pytest

from app.services.profile import basics

TODAY = date(2026, 12, 27)

TOMAS = """Tomas Silva
Lisbon, Portugal | tomas.silva@example.com
SUMMARY
Full-stack developer, 4 years, mostly Vue and Python.
EXPERIENCE
Software Developer, Atlantico Systems (2021 - present)
- Built Vue 3 dashboards and Django REST APIs.
Junior Developer, WebFabrica (2020 - 2021)
- Maintained jQuery and PHP websites.
EDUCATION
BSc Informatics, University of Lisbon (2016 - 2020)"""


def test_reads_location_and_stated_years():
    b = basics(TOMAS, today=TODAY)
    assert (b.city, b.country) == ("Lisbon", "Portugal")
    assert b.experience_years == 4  # the CV says so; preferred over date arithmetic


def test_years_from_experience_dates_only_never_education():
    text = TOMAS.replace("Full-stack developer, 4 years,", "Full-stack developer,")
    # 2020 - present, merged; the 2016 - 2020 degree doesn't count.
    assert basics(text, today=TODAY).experience_years == pytest.approx(6.9, abs=0.1)


@pytest.mark.parametrize(
    ("header", "city", "country"),
    [
        ("Jane Doe · Cairo, Egypt · +20 100 000 0000", "Cairo", "Egypt"),
        ("Location: Berlin, Germany", "Berlin", "Germany"),
        ("jane@example.com | Austin, TX", "Austin", "United States"),
        ("London, UK", "London", "United Kingdom"),
        ("Remote (Portugal)", None, "Portugal"),
        ("Jane Doe | jane@example.com", None, None),
    ],
)
def test_location_formats(header, city, country):
    b = basics(f"Jane Doe\n{header}\nEXPERIENCE\nEngineer, Acme (2019 - 2021)", today=TODAY)
    assert (b.city, b.country) == (city, country)


def test_month_ranges_and_overlaps():
    text = (
        "EXPERIENCE\nLead, A (Jan 2020 - Jun 2022)\nAdvisor, B (03/2021 - 12/2021)\n"
        "Engineer, C (Sep 2022 – Present)"
    )
    # Jan 2020 - Jun 2022 (2.5y, B overlaps) + Sep 2022 - Dec 2026 (4.3y)
    assert basics(text, today=TODAY).experience_years == pytest.approx(6.8, abs=0.1)


def test_nothing_found():
    b = basics("Jane Doe\nSKILLS\nPython", today=TODAY)
    assert (b.city, b.country, b.experience_years) == (None, None, None)
