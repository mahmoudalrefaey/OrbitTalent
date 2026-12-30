import re
from pathlib import Path

import pytest

from app.core.social import SITES, is_code, is_social
from app.schemas.profile import About
from app.services import privacy

WEBSITE = Path(__file__).parents[2] / "frontend/src/components/link-icon.tsx"


@pytest.mark.parametrize(
    "url",
    [
        "https://www.linkedin.com/in/omar/",
        "eg.linkedin.com/in/omar/en",
        "https://GitHub.com/omar",
        "https://x.com/omar?s=20",
        "https://www.youtube.com/@omar",
        "https://medium.com/@omar",
        "https://omar.medium.com",
        "https://stackoverflow.com/users/12/omar",
        "https://www.facebook.com/profile.php?id=12",
    ],
)
def test_a_persons_page_is_social(url):
    assert is_social(url) and not is_code(url)


@pytest.mark.parametrize(
    "url",
    [
        "https://github.com/omar/ledger",
        "https://github.com",
        "https://gist.github.com/omar",
        "https://gitlab.com/omar/ledger",
        "https://www.linkedin.com/jobs/view/12",
        "https://x.com/omar/status/12",
        "https://www.youtube.com/watch?v=abc",
        "https://medium.com/@omar/a-post",
        "https://github.com.example.net/omar",
        "https://omar.example.com",
        "https://[broken",
    ],
)
def test_anything_else_is_not(url):
    assert not is_social(url)


def test_the_website_uses_the_same_list():
    found = re.findall(
        r'^  "([\w.]+)": \[.*, /\^\((.+)\)\$/i\],$', WEBSITE.read_text("utf-8"), re.M
    )
    assert {site: rule.replace("\\/", "/") for site, rule in found} == SITES


def test_a_profile_keeps_only_social_links():
    repo, mine = "https://github.com/omar/ledger", "https://github.com/omar"
    about = About(links=[repo, mine, "https://omar.example.com"], portfolio=repo)
    assert (about.links, about.portfolio) == ([mine], "")
    assert About(portfolio="omar.example.com").portfolio == "https://omar.example.com"


def test_a_cv_gives_social_links_and_the_persons_own_website():
    text = (
        "Omar Test\nlinkedin.com/in/omar | https://github.com/omar/ledger | https://omar.example.com\n"
        "Work experience\nEngineer, https://company.example\nProjects\nhttps://github.com/omar/other\n"
    )
    _phone, links, website = privacy.contacts(text)
    assert links == ["https://linkedin.com/in/omar"]
    assert website == "https://omar.example.com"
    assert privacy.contacts("Omar\nWork experience\nhttps://company.example")[2] == ""
