"""Post-check for AI rewrites: an edit may only rephrase what the CV already says.

Blocks an edit that adds a number, date or metric, a name (employer, school, product) or a
job skill that the source CV doesn't contain anywhere, or that is longer than the space.
"""

import re

from app.services.cascade.keywords import mentions
from app.services.tailoring.spans import norm

_NUMBER = re.compile(r"\d+(?:[.,]\d+)*\s*%?")
_WORD = re.compile(r"[A-Za-z][A-Za-z0-9&+#.\-]*[A-Za-z0-9+#]|[A-Za-z]")
# Capitalised words that are ordinary at the start of CV phrases, not names.
_COMMON = {
    "i",
    "a",
    "an",
    "the",
    "and",
    "or",
    "of",
    "for",
    "in",
    "on",
    "at",
    "to",
    "with",
    "by",
    "led",
    "built",
    "designed",
    "developed",
    "managed",
    "created",
    "improved",
    "delivered",
    "drove",
    "owned",
    "worked",
    "launched",
    "reduced",
    "increased",
    "implemented",
    "migrated",
    "maintained",
    "wrote",
    "trained",
    "mentored",
    "collaborated",
    "supported",
    "automated",
    "optimised",
    "optimized",
    "partnered",
    "ran",
    "shipped",
    "senior",
    "junior",
    "lead",
    "summary",
    "experience",
    "skills",
    "education",
    "projects",
    "responsible",
    "using",
    "including",
    "across",
    "over",
    "from",
    "as",
    "my",
    "our",
    "their",
}


def _numbers(text: str) -> set[str]:
    return {re.sub(r"\s+", "", m.group(0)).rstrip(".,") for m in _NUMBER.finditer(text)}


def _names(text: str) -> set[str]:
    """Capitalised or ALL-CAPS words that look like names, ignoring sentence starts."""
    out = set()
    for sentence in re.split(r"(?<=[.!?;:•|])\s+|\n", text):
        words = _WORD.findall(sentence)
        for i, w in enumerate(words):
            if w.casefold() in _COMMON:
                continue
            if (w[0].isupper() and i > 0) or (len(w) >= 2 and w.isupper()):
                out.add(w)
    return out


def problems(
    source_text: str,
    new_text: str,
    *,
    max_chars: int,
    job_terms: list[str],
    cv_text: str | None = None,
) -> list[str]:
    """Numbers must come from the span itself (a metric can't move to another bullet);
    names and skills may come from anywhere in the CV (`cv_text`, default: the span)."""
    src = norm(source_text)
    whole = norm(cv_text) if cv_text is not None else src
    src_fold = whole.casefold()
    new = norm(new_text)
    issues: list[str] = []
    if not new:
        issues.append("The rewrite is empty.")
        return issues
    if max_chars and len(new) > max_chars:
        issues.append(f"Too long for the space it has ({len(new)} of {max_chars} characters).")
    src_numbers = _numbers(src)
    added_numbers = sorted(n for n in _numbers(new) if n not in src_numbers)
    if added_numbers:
        issues.append(f"Adds numbers or dates your CV doesn't contain: {', '.join(added_numbers)}.")
    terms = {t.casefold() for t in job_terms}
    added_names = sorted(
        n for n in _names(new) if n.casefold() not in src_fold and n.casefold() not in terms
    )
    if added_names:
        issues.append(f"Adds names your CV doesn't mention: {', '.join(added_names[:6])}.")
    added_skills = sorted({t for t in job_terms if mentions(new, t) and not mentions(whole, t)})
    if added_skills:
        issues.append(f"Claims skills your CV doesn't show: {', '.join(added_skills)}.")
    return issues
