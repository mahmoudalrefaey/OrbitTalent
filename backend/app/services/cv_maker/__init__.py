"""Makes a CV from a profile: content -> one LaTeX design -> PDF. AI only takes part in
`wording`, when the person asks for better words."""

from app.services.cv_maker.content import as_text, build, offer, thin, units, with_edits
from app.services.cv_maker.render import CannotMake, Result, make

__all__ = [
    "CannotMake",
    "Result",
    "as_text",
    "build",
    "make",
    "offer",
    "thin",
    "units",
    "with_edits",
]
