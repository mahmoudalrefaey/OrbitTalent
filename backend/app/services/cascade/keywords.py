"""T0: required-skill keyword gate (word boundaries plus common aliases)."""

import re
from dataclasses import dataclass
from functools import lru_cache

# Canonical (casefolded) skill -> other spellings that mean the same thing.
ALIASES: dict[str, tuple[str, ...]] = {
    "javascript": ("js", "ecmascript", "es6"),
    "typescript": ("ts",),
    "postgresql": ("postgres", "psql"),
    "kubernetes": ("k8s",),
    "golang": ("go lang",),
    "go": ("golang",),
    "node.js": ("nodejs", "node js", "node"),
    "react": ("react.js", "reactjs"),
    "vue": ("vue.js", "vuejs"),
    "next.js": ("nextjs",),
    "c#": ("csharp", "c sharp"),
    "c++": ("cpp",),
    ".net": ("dotnet", "asp.net"),
    "amazon web services": ("aws",),
    "aws": ("amazon web services",),
    "google cloud": ("gcp", "google cloud platform"),
    "gcp": ("google cloud", "google cloud platform"),
    "microsoft azure": ("azure",),
    "machine learning": ("ml",),
    "artificial intelligence": ("ai",),
    "natural language processing": ("nlp",),
    "continuous integration": ("ci/cd", "ci"),
    "ci/cd": ("continuous integration", "continuous delivery"),
    "user experience": ("ux",),
    "search engine optimization": ("seo",),
    "mongodb": ("mongo",),
    "scikit-learn": ("sklearn", "scikit learn"),
    "tensorflow": ("tf",),
}


@dataclass(frozen=True)
class GateResult:
    passed: bool
    matched: list[str]
    missing: list[str]
    required_ratio: float


# Short skills that are also ordinary words or abbreviations ("go", "it", "ml"). They match
# only in the case written in the criteria or in capitals ("Go"/"GO", "R", "AI").
AMBIGUOUS = {"go", "r", "c", "ai", "ml", "tf", "ci", "ts", "it", "d", "qa", "ux"}


@lru_cache(maxsize=2048)
def _pattern(term: str, case_sensitive: bool) -> re.Pattern[str]:
    words = [re.escape(w) for w in re.split(r"[\s\-_]+", term.strip()) if w]
    body = r"[\s\-_]*".join(words)
    flags = 0 if case_sensitive else re.IGNORECASE
    return re.compile(rf"(?<![\w+#]){body}(?![\w+#])", flags)


def _variants(skill: str) -> list[tuple[str, bool]]:
    term = skill.strip()
    out: list[tuple[str, bool]] = []
    for v in (term, *ALIASES.get(term.casefold(), ())):
        if v.casefold() in AMBIGUOUS:
            out.extend([(v, True), (v.upper(), True)])
        else:
            out.append((v, False))
    return out


def mentions(text: str, skill: str) -> bool:
    return any(_pattern(v, cs).search(text) for v, cs in _variants(skill))


def keyword_gate(text: str, required: list[str], *, min_ratio: float) -> GateResult:
    """Pass when at least `min_ratio` of the required skills appear in the CV."""
    matched = [s for s in required if mentions(text, s)]
    missing = [s for s in required if s not in matched]
    ratio = len(matched) / len(required) if required else 1.0
    return GateResult(
        passed=not required or ratio + 1e-9 >= min_ratio,
        matched=matched,
        missing=missing,
        required_ratio=ratio,
    )
