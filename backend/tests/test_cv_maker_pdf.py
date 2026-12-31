"""The real PDFs, made with LaTeX. GitHub runs these inside the built server image, so they also
notice when an updated font no longer matches `letters.json`."""

import copy
import os
import re
import subprocess
import threading
import time
import unicodedata

import pymupdf
import pytest

from app.schemas.cv_maker import Choices, Content
from app.schemas.profile import ProfilePatch
from app.services import convert, cv_maker, parsing
from app.services.cv_maker import render
from app.services.cv_maker.designs import COLOURS, DESIGNS
from tests.cv_people import KINDS, MAIL, NAMES, PERSONAL, person

pytestmark = pytest.mark.skipif(render.xelatex() is None, reason="LaTeX isn't installed here")

EVERY = pytest.mark.parametrize("design", list(DESIGNS))
BOTH = pytest.mark.parametrize("lang", ["en", "ar"])


def content(p: ProfilePatch, lang: str, **choices) -> Content:
    return cv_maker.build(p, NAMES[lang], MAIL, Choices(lang=lang, **choices))


def read(pdf: bytes) -> str:
    return parsing.extract(pdf, "pdf", max_pages=30).text


def flat(text: str) -> str:
    """Without vowel marks: where a mark sits in a PDF doesn't always say whose it is."""
    text = re.sub("[\u064b-\u0652]", "", unicodedata.normalize("NFKC", text))
    return re.sub(r"\s+", " ", text).strip()


def pieces(c: Content) -> list[str]:
    out = [c.name, c.headline, *(x.text for x in c.contact)]
    for s in c.sections:
        out += [s.title, s.text, *s.words]
        for e in s.entries:
            out += [e.title, e.org, e.dates, *e.lines]
    return [flat(x) for x in out if x]


@EVERY
@BOTH
@pytest.mark.parametrize("kind", KINDS)
def test_software_reads_back_every_word(design, lang, kind):
    c = content(person(lang, kind), lang, personal=PERSONAL)
    done = cv_maker.make(design, "navy", c)
    text = read(done.pdf)
    got = flat(text)
    # Our reader turns the two numbers of a grade around in an Arabic line.
    missing = [x for x in pieces(c) if x not in got and "3.4 / 4.0" not in x]
    assert missing == [] and done.left_out == ()
    lines = text.split("\n")
    assert all(s.title in lines for s in c.sections)
    assert done.pages <= (3 if kind == "long" else 2)


@EVERY
@BOTH
def test_words_in_the_other_language_read_right(design, lang):
    """Someone who wrote their profile in English can still choose Arabic, and the other way."""
    c = content(person("en" if lang == "ar" else "ar", "normal"), lang)
    done = cv_maker.make(design, "navy", c)
    assert done.left_out == ()
    text = flat(read(done.pdf))
    sentences = [
        x for s in c.sections for x in (s.text, *(ln for e in s.entries for ln in e.lines))
    ]
    assert [x for x in sentences if flat(x) not in text] == []


@EVERY
@BOTH
def test_nothing_is_cut_off_and_no_title_is_left_alone(design, lang):
    p = person(lang, "long")
    p.work = [w.model_copy(update={"id": f"x{i}"}) for i, w in enumerate(p.work * 8)]
    p.education = [e.model_copy(update={"id": f"y{i}"}) for i, e in enumerate(p.education * 8)]
    c = content(p, lang)
    titles = {s.title for s in c.sections}
    with pymupdf.open(stream=cv_maker.make(design, "black", c).pdf) as doc:
        assert len(doc) > 4
        for page in doc:
            blocks = [b for b in page.get_text("blocks") if b[4].strip()]
            assert min(b[0] for b in blocks) >= 28 and max(b[2] for b in blocks) <= 595 - 28
            assert max(b[3] for b in blocks) <= 842 - 14
        for n in range(len(doc)):
            lines = parsing.in_reading_order(doc[n].get_text()).strip().split("\n")
            body = [ln.strip() for ln in lines if ln.strip() and not ln.strip().isdigit()]
            assert body[-1] not in titles


@pytest.mark.parametrize("colour", list(COLOURS))
def test_every_colour(colour):
    pdf = cv_maker.make("modern", colour, content(person(), "en")).pdf
    with pymupdf.open(stream=pdf) as doc:
        used = {s["color"] for b in doc[0].get_text("dict")["blocks"] for ln in b["lines"]
                for s in ln["spans"]}  # fmt: skip
    assert int(COLOURS[colour], 16) in used


@EVERY
@BOTH
def test_a_tailored_line_is_the_only_difference(design, lang):
    c = content(person(lang), lang)
    new = {
        "en": "Zebra quality checks: juggled 57 extra jobs & saved 12% (Q4)",
        "ar": "أنجزت فحوص الجودة باستخدام Jira وخفضت الوقت بنسبة كبيرة",
    }[lang]
    changed = cv_maker.with_edits(c, {"work.0.1": new})
    before, after = (
        [flat(x) for x in read(cv_maker.make(design, "navy", x).pdf).split("\n")]
        for x in (c, changed)
    )
    assert [x for x in after if x not in before] and any(new in x for x in after)
    assert len([x for x in after if x not in before]) == 1


# ----------------------------------------------------------------------------- safety

BAD = [
    r"\input{/etc/passwd}",
    r"\write18{touch /tmp/owned}\immediate\write18{touch /tmp/owned}",
    r"^^5cinput{/etc/passwd} ^^M",
    r"}}\end{document}\begin{x}",
    r"$x_1^2$ & #1 ~ % \\ \par @@fonts@@",
    r"\csname input\endcsname /etc/passwd",
    r"\special{pdf:put @catalog <</OpenAction 1>>} )>> /S /JavaScript /JS (x",
    r"\openin5=/etc/passwd \read5 to\x \x",
    "نص \\input{/etc/passwd} عربي 100% #",
]
KEEP = {"start", "end", "level", "type", "kind", "id", "now", "years", "link", "links",
        "portfolio", "year", "birth", "gender", "military", "marital", "licence"}  # fmt: skip


def poisoned(x, bad, key=""):
    if isinstance(x, dict):
        return {k: poisoned(v, bad, k) for k, v in x.items()}
    if isinstance(x, list):
        return [poisoned(v, bad, key) for v in x]
    return f"{x} {bad}" if isinstance(x, str) and x and key not in KEEP else x


@pytest.mark.parametrize("n", range(len(BAD)))
@BOTH
def test_typed_commands_are_only_text(n, lang, tmp_path):
    c = content(person(lang), lang, personal=PERSONAL)
    c = Content.model_validate(poisoned(c.model_dump(exclude={"lang"}), BAD[n]) | {"lang": lang})
    for x in c.contact:
        x.link = x.link and x.link + BAD[n]
    done = cv_maker.make(list(DESIGNS)[n % 6], "navy", c)
    text = read(done.pdf)
    assert "root:" not in text and "daemon" not in text
    assert not os.path.exists("/tmp/owned")  # noqa: S108
    with pymupdf.open(stream=done.pdf) as doc:
        assert "OpenAction" not in doc.xref_object(doc.pdf_catalog())
        for i in range(1, doc.xref_length()):
            outside = re.sub(r"\((?:\\.|[^()\\])*\)", "()", doc.xref_object(i, compressed=True))
            assert "JavaScript" not in outside and "/Launch" not in outside
        links = [ln for page in doc for ln in page.get_links()]
        assert links and all(ln["kind"] == pymupdf.LINK_URI for ln in links)
    if lang == "en" and n == 0:
        assert r"Accountant \input{/etc/passwd}" in flat(text)


def test_addresses_keep_their_characters():
    p = person()
    p.about.portfolio = "https://example.com/~omar/a_b?x=1&y=%20#top"
    with pymupdf.open(stream=cv_maker.make("classic", "navy", content(p, "en")).pdf) as doc:
        uris = [ln["uri"] for ln in doc[0].get_links()]
    assert "https://example.com/%7Eomar/a_b?x=1&y=%20#top" in uris and f"mailto:{MAIL}" in uris


def test_characters_no_font_has_are_reported():
    p = person()
    p.about.headline = "Accountant \U0001f600 漢 ✓ é Ж"
    done = cv_maker.make("modern", "navy", content(p, "en"))
    assert set(done.left_out) == {"\U0001f600", "漢", "✓"}
    assert "Accountant" in read(done.pdf) and "é Ж" in flat(read(done.pdf))


def test_odd_invisible_characters_do_no_harm():
    p = person()
    p.about.headline = "a\u202ec\u2066d\u200f\ufeff b\u00a0c \ue000"
    assert "acd b c" in flat(read(cv_maker.make("line", "navy", content(p, "en")).pdf))


# ----------------------------------------------------------------------------- limits


def test_the_biggest_profile_allowed():
    long = "\n".join(["Kept the shop open and the shelves full, every single day of the week"] * 42)
    p = ProfilePatch.model_validate(
        {
            "work": [
                {"id": str(i), "title": "Shop manager", "company": "Shop", "details": long[:3000]}
                for i in range(40)
            ]
        }
    )
    start = time.monotonic()
    assert cv_maker.make("executive", "navy", content(p, "en")).pages > 20
    assert time.monotonic() - start < render.TIMEOUT_S


def test_two_people_at_once_take_turns():
    c = content(person(), "en")
    results: list[int] = []
    threads = [
        threading.Thread(target=lambda: results.append(cv_maker.make("tech", "navy", c).pages))
        for _ in range(3)
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert results == [1, 1, 1]


def test_a_clear_message_when_its_busy_or_slow(monkeypatch):
    c = content(person(), "en")
    monkeypatch.setattr(convert, "WAIT_S", 0.01)
    with convert.one_at_a_time(), pytest.raises(cv_maker.CannotMake, match="right now"):
        cv_maker.make("modern", "navy", c)

    def slow(*_a, **_k):
        raise subprocess.TimeoutExpired("xelatex", 1)

    monkeypatch.setattr(subprocess, "run", slow)
    with pytest.raises(cv_maker.CannotMake, match="too long"):
        cv_maker.make("modern", "navy", copy.deepcopy(c))
    monkeypatch.undo()
    assert cv_maker.make("modern", "navy", c).pages == 1  # the turn was given back
