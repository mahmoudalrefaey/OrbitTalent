"""Symbols a CV's font keeps under private codes are read as the characters they show."""

import uuid

import pytest
from sqlalchemy import select

from app.core import glyphs
from app.core.db import get_sessionmaker
from app.models import CandidateProfile, CVChunk, CVDocument, Profile
from app.services import parsing
from app.services.tailoring import spans
from tests.cvfiles import make_pdf

LINE = "Support \ue081L2\ue082 | API\ue092 2020 \ue089 2022"
READ = "Support (L2) | API: 2020 – 2022"


def private_pdf(text: str, font: str) -> bytes:
    """A one-line PDF whose font gives each character of `text` as its own code."""
    codes = {ch: i for i, ch in enumerate(dict.fromkeys(text), start=33)}
    pairs = "\n".join(f"<{c:02X}> <{ord(ch):04X}>" for ch, c in codes.items())
    cmap = (
        "/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /X def\n"
        "1 begincodespacerange <00> <FF> endcodespacerange\n"
        f"{len(codes)} beginbfchar\n{pairs}\nendbfchar endcmap end end"
    )
    shown = "".join(f"{codes[ch]:02X}" for ch in text)
    page = f"BT /F1 11 Tf 40 700 Td <{shown}> Tj ET"
    widths = " ".join(["600"] * len(codes))
    objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R "
        "/Resources << /Font << /F1 4 0 R >> >> >>",
        f"<< /Type /Font /Subtype /TrueType /BaseFont /{font} /FirstChar 33 "
        f"/LastChar {32 + len(codes)} /Widths [{widths}] /FontDescriptor 7 0 R /ToUnicode 6 0 R >>",
        f"<< /Length {len(page)} >>\nstream\n{page}\nendstream",
        f"<< /Length {len(cmap)} >>\nstream\n{cmap}\nendstream",
        f"<< /Type /FontDescriptor /FontName /{font} /Flags 4 /FontBBox [0 -200 1000 900] "
        "/ItalicAngle 0 /Ascent 900 /Descent -200 /CapHeight 700 /StemV 80 >>",
    ]
    out, starts = "%PDF-1.4\n", []
    for n, body in enumerate(objects, start=1):
        starts.append(len(out))
        out += f"{n} 0 obj\n{body}\nendobj\n"
    table = "".join(f"{at:010d} 00000 n \n" for at in starts)
    out += f"xref\n0 8\n0000000000 65535 f \n{table}"
    out += f"trailer << /Size 8 /Root 1 0 R >>\nstartxref\n{out.index('xref')}\n%%EOF"
    return out.encode("ascii")


@pytest.mark.parametrize("font", ["Inter-Regular", "AAAAAA+Inter-Bold", "InterDisplay-Medium"])
def test_a_cv_in_inter_reads_as_it_looks(font):
    pdf = private_pdf(LINE, font)
    assert parsing.extract(pdf, "pdf", max_pages=3).text == READ
    assert [u.text for u in spans.pdf_units(pdf)] == [READ]


def test_the_same_codes_in_another_font_are_not_guessed():
    pdf = private_pdf("Call \ue081 me", "Interstate-Regular")
    assert parsing.extract(pdf, "pdf", max_pages=3).text == "Call me"
    assert [u.text for u in spans.pdf_units(pdf)] == ["Call me"]


def test_symbol_bullets_and_unknown_icons():
    assert parsing.normalise("\uf0b7 Led a team\n\uf0a7 Cut costs\n\uf095 0100") == (
        "• Led a team\n▪ Cut costs\n0100"
    )
    assert glyphs.readable("\uf0d8 Next", "ABCDEF+Wingdings-Regular") == "➢ Next"


def test_new_text_uses_the_form_the_font_has():
    has = {ord(c) for c in "ab(\ue089"}.__contains__
    assert glyphs.writable("a – (b", "Inter-Regular", has) == "a \ue089 (b"
    assert glyphs.writable("a – (b", "Arial", has) == "a – (b"


def test_saved_text_is_corrected_only_for_people_whose_cv_uses_inter(db_clean, storage):
    from app.services.glyph_repair import repair

    files = {
        "inter": private_pdf(LINE, "Inter-Regular"),
        "other": private_pdf(LINE, "Icons"),
        "plain": make_pdf(),
    }
    ids = {}
    with get_sessionmaker()() as s:
        for name, data in files.items():
            uid = ids[name] = uuid.uuid4()
            s.add(Profile(user_id=uid, account_type="candidate", email=f"{name}@example.com"))
            s.flush()
            path = f"u/{uid}/cv.pdf"
            storage.put(path, data, "application/pdf")
            text = LINE if name != "plain" else "Plain"
            doc = CVDocument(
                user_id=uid,
                storage_path=path,
                filename="cv.pdf",
                kind="pdf",
                size_bytes=len(data),
                sha256=name.ljust(64, "0"),
                text=text,
                parse_status="parsed",
            )
            s.add(doc)
            s.flush()
            s.add(CVChunk(document_id=doc.id, user_id=uid, position=0, section="x", text=text))
            s.add(CandidateProfile(user_id=uid, work=[{"details": text, "n": 1}]))
        s.commit()
        before = s.scalar(
            select(CandidateProfile.updated_at).where(CandidateProfile.user_id == ids["inter"])
        )
        assert repair(s, storage, apply=False) == 6
        s.commit()
        assert s.scalar(select(CVDocument.text).where(CVDocument.user_id == ids["inter"])) == LINE

        assert repair(s, storage, apply=True) == 6
        s.commit()
        s.expire_all()
        good = {"inter": READ, "other": "Support L2 | API 2020 2022", "plain": "Plain"}
        for name, text in good.items():
            uid = ids[name]
            assert s.scalar(select(CVDocument.text).where(CVDocument.user_id == uid)) == text
            assert s.scalar(select(CVChunk.text).where(CVChunk.user_id == uid)) == text
            profile = s.get(CandidateProfile, uid)
            assert profile.work == [{"details": text, "n": 1}]
            if name == "inter":
                assert profile.updated_at == before
        assert repair(s, storage, apply=True) == 0
