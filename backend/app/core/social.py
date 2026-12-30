"""Which web addresses are someone's page on a social site. A repository, a post or a video on
the same site isn't. The website has the same list in frontend/src/components/link-icon.tsx;
tests/test_social_links.py fails when they differ."""

import re
from urllib.parse import urlsplit

_ONE = r"[^/]+"
SITES = {
    "linkedin.com": r"(in|pub)/.+",
    "github.com": _ONE,
    "gitlab.com": _ONE,
    "x.com": _ONE,
    "twitter.com": _ONE,
    "facebook.com": _ONE,
    "fb.com": _ONE,
    "instagram.com": _ONE,
    "youtube.com": r"@[^/]+|(channel|c|user)/[^/]+",
    "behance.net": _ONE,
    "dribbble.com": _ONE,
    "figma.com": r"@[^/]+",
    "codepen.io": _ONE,
    "medium.com": _ONE,
    "stackoverflow.com": r"users/\d+(/[^/]+)?",
    "t.me": _ONE,
}


def _parts(url: str) -> tuple[str, str, str]:
    """The part before the site ("www"), the site, and the path."""
    try:
        at = urlsplit(url if re.match(r"https?://", url, re.I) else f"https://{url}")
        host = (at.hostname or "").split(".")
    except ValueError:
        return "", "", ""
    return ".".join(host[:-2]), ".".join(host[-2:]), at.path.strip("/")


def is_social(url: str) -> bool:
    before, site, path = _parts(url)
    if site == "medium.com" and before not in ("", "www"):
        return not path  # omar.medium.com
    # eg.linkedin.com and m.facebook.com are the same site; gist.github.com isn't.
    return (
        site in SITES
        and re.fullmatch(r"(www|m|mobile|[a-z]{2})?", before) is not None
        and re.fullmatch(SITES[site], path, re.I) is not None
    )


def site_of(url: str) -> str:
    return _parts(url)[1]


def is_code(url: str) -> bool:
    """A repository or a snippet, which belongs under projects."""
    return _parts(url)[1] in ("github.com", "gitlab.com") and not is_social(url)
