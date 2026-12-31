"""Making a CV from the profile: what the person chooses, and the content it leads to."""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, Field

from app.core.security import CONSENT_VERSION
from app.schemas.base import Out, WaitingOut
from app.schemas.profile import Paragraphs

DesignId = Literal["modern", "classic", "line", "tech", "graduate", "executive"]
Colour = Literal["navy", "black", "coral", "green", "plum"]
CVLang = Literal["en", "ar"]
PersonalFact = Literal["birth", "nationality", "gender", "military", "marital", "licence"]
# A part of the profile ("summary", "phone"), or one item in it ("work:<its id>").
Part = Annotated[str, Field(pattern=r"^[a-z]{1,20}(:.{1,220})?$")]


class Choices(BaseModel):
    design: DesignId = "modern"
    colour: Colour = "navy"
    lang: CVLang = "en"
    # Switched off. Whatever is added to the profile later is on until it's switched off here.
    hide: Annotated[list[Part], Field(max_length=300)] = []
    # Off until ticked.
    personal: Annotated[list[PersonalFact], Field(max_length=6)] = []


class Entry(BaseModel):
    title: str
    org: str = ""
    dates: str = ""
    link: str = ""
    lines: list[str] = []


class Section(BaseModel):
    id: str
    title: str
    entries: list[Entry] = []
    words: list[str] = []  # short things, in one flowing paragraph
    text: str = ""


class Contact(BaseModel):
    text: str
    link: str = ""


class Content(BaseModel):
    """Every word on the CV. Kept with a saved CV, so tailoring can change it and make it again."""

    lang: CVLang
    name: str
    headline: str = ""
    contact: list[Contact] = []
    sections: list[Section] = []


class Made(BaseModel):
    """`cv_documents.made`."""

    choices: Choices
    content: Content


def choices_of(made: Any) -> Any:
    """What the website gets of `Made`."""
    return made.get("choices") if isinstance(made, dict) and "content" in made else made


MadeWith = Annotated[Choices | None, BeforeValidator(choices_of)]


class MakerItem(Out):
    id: str
    title: str
    note: str


class MakerPart(Out):
    id: str
    items: list[MakerItem] = []


class MakerOut(Out):
    """What the profile has to offer. Only parts with something in them are listed."""

    contact: list[MakerItem]
    parts: list[MakerPart]
    personal: list[MakerItem]
    # Empty when there's enough for a CV; otherwise what to add first.
    missing: list[Literal["name", "history", "more"]]
    choices: Choices


class CVPreviewOut(Out):
    page_count: int
    # The first pages, as PNG pictures in base64.
    pages: list[str]
    # Characters none of the fonts can show, such as emoji. They're not on the CV.
    left_out: list[str]


class Worded(BaseModel):
    """One part in `cv_wordings.parts`."""

    original: str
    improved: str = ""  # empty: the AI had nothing better that is also true
    question: str = ""
    text: str = ""  # the person's own change to the improved words
    own: bool = False  # they chose their own words

    def chosen(self) -> str:
        return "" if self.own else self.text or self.improved


class WordingPart(Out):
    id: str
    title: str
    original: str
    improved: str
    question: str
    text: str
    own: bool
    # new: not improved yet; private: has details we don't send to the AI; kept: the person's own
    # words stay, because no better version was also true.
    state: Literal["new", "private", "kept", "improved"]


class WordingOut(Out):
    status: Literal["ready", "pending", "processing", "failed"]
    error: str
    waiting: WaitingOut | None
    parts: list[WordingPart]
    used: int
    limit: int
    # Whether the AI may see the address of their own website; null when they don't have one.
    websites: bool | None


class ImproveIn(BaseModel):
    # The date of the privacy notice shown next to the button.
    cv_consent: str = Field(pattern=f"^{CONSENT_VERSION}$")


class WebsitesIn(BaseModel):
    agreed: bool


class WordingPatch(BaseModel):
    id: Part
    own: bool
    text: Paragraphs = ""


class SaveMadeIn(Choices):
    label: str | None = Field(None, max_length=120)
