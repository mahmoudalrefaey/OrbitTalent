"""Make a CV from my profile: see it, download it, or save it to My CVs. The words are always the
signed-in person's own profile, read here; the request only says what to show and how."""

import base64
import hashlib
import re
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.core.errors import conflict
from app.models import CVWording, Profile, QuotaCounter
from app.routers.hr_candidates import clean_filename
from app.routers.me_coach import cached, cannot_make, cv_out, file_response, get_cv, store_cv
from app.schemas.base import WaitingOut
from app.schemas.coach import CVOut
from app.schemas.cv_maker import (
    Choices,
    Content,
    CVPreviewOut,
    ImproveIn,
    Made,
    MakerOut,
    SaveMadeIn,
    WebsitesIn,
    Worded,
    WordingOut,
    WordingPart,
    WordingPatch,
)
from app.schemas.profile import ProfilePatch
from app.services import candidate_profile, coach, cv_maker, queue, quotas
from app.services.accounts import renew_cv_consent
from app.services.cv_maker import wording
from app.services.storage import Storage, get_storage
from app.services.tailoring import spans
from app.tenancy import DB, Candidate, CandidateContext

router = APIRouter(prefix="/me", tags=["cv maker"])

TOO_LITTLE = (
    "There isn't enough on this CV yet. Switch some parts back on, or add more to your profile."
)


def _content(db: DB, ctx: CandidateContext, choices: Choices) -> Content:
    account = db.get(Profile, ctx.user_id)
    assert account is not None  # `Candidate` makes sure of it
    mine = candidate_profile.read(db, ctx.user_id)
    saved = coach.saved_words(db.get(CVWording, ctx.user_id))
    said = {p.id: p.text for p in wording.pieces(mine)}
    better = {i: w.chosen() for i, w in saved.items() if said.get(i) == w.original}
    return cv_maker.build(
        wording.with_wording(mine, better), account.name or "", account.email, choices
    )


def _make(db: DB, ctx: CandidateContext, choices: Choices) -> tuple[Content, cv_maker.Result]:
    content = _content(db, ctx, choices)
    if cv_maker.thin(content):
        raise conflict(TOO_LITTLE)
    db.commit()  # nobody else has to wait for this connection while the CV is made
    source = f"{choices.design} {choices.colour} {content.model_dump_json()}"

    def make() -> cv_maker.Result:
        with quotas.reserved([quotas.cv_maker_limit(str(ctx.user_id))]):
            return cv_maker.make(choices.design, choices.colour, content)

    try:
        return content, cached(f"made:{hashlib.sha256(source.encode()).hexdigest()}", make)
    except cv_maker.CannotMake as exc:
        raise cannot_make(exc) from exc


def _filename(content: Content) -> str:
    return clean_filename(f"{content.name} - CV.pdf")


def _first_choices(p: ProfilePatch) -> Choices:
    """Arabic for a profile that is mostly written in it."""
    text = " ".join([p.about.headline, p.about.summary, *(w.title + w.details for w in p.work)])
    arabic, latin = (
        len(re.findall(rf"[{letters}]", text)) for letters in ("\u0621-\u064a", "A-Za-z")
    )
    return Choices(lang="ar" if arabic > latin else "en")


@router.get("/cv-maker", response_model=MakerOut)
def what_can_go_on_my_cv(ctx: Candidate, db: DB, cv_id: int | None = None) -> MakerOut:
    """`cv_id`: start from the choices an earlier CV was made with."""
    mine = candidate_profile.read(db, ctx.user_id)
    made = get_cv(db, ctx, cv_id).made if cv_id is not None else None
    choices = Made.model_validate(made).choices if made else _first_choices(mine)
    contact, parts, personal = cv_maker.offer(mine)
    everything = _content(db, ctx, Choices(lang=choices.lang))
    return MakerOut(
        contact=contact,
        parts=parts,
        personal=personal,
        missing=cv_maker.thin(everything),
        choices=choices,
    )


@router.post("/cv-maker/preview", response_model=CVPreviewOut)
def preview_my_cv(body: Choices, ctx: Candidate, db: DB) -> CVPreviewOut:
    _, done = _make(db, ctx, body)
    shown = range(min(done.pages, spans.PDF_MAX_PAGES))
    return CVPreviewOut(
        page_count=done.pages,
        pages=[base64.b64encode(spans.render_page(done.pdf, n)).decode() for n in shown],
        left_out=list(done.left_out),
    )


@router.post("/cv-maker/file")
def download_my_cv(body: Choices, ctx: Candidate, db: DB) -> Response:
    content, done = _make(db, ctx, body)
    return file_response(done.pdf, "pdf", _filename(content))


@router.post("/cvs/made", response_model=CVOut, status_code=status.HTTP_201_CREATED)
def save_my_cv(
    body: SaveMadeIn, ctx: Candidate, db: DB, storage: Annotated[Storage, Depends(get_storage)]
) -> CVOut:
    """It joins My CVs, where it can be checked for a job and tailored like any other. It stays as
    it is when the profile changes."""
    choices = Choices.model_validate(body.model_dump(exclude={"label"}))
    content, done = _make(db, ctx, choices)
    named = f"{choices.design.capitalize()} CV" + (" in Arabic" if choices.lang == "ar" else "")
    doc = store_cv(
        db,
        storage,
        ctx,
        data=done.pdf,
        kind="pdf",
        filename=_filename(content),
        label=(body.label or "").strip() or named,
        made=Made(choices=choices, content=content),
    )
    db.refresh(doc)
    return cv_out(doc)


# ============================================================================ better words


def _wording_out(db: DB, ctx: CandidateContext) -> WordingOut:
    db.flush()
    row = db.get(CVWording, ctx.user_id, populate_existing=True)
    saved = coach.saved_words(row)
    found, safe = coach.safe_pieces(db, ctx.user_id)
    lim = quotas.cv_wording_limit(str(ctx.user_id))
    used = db.scalar(
        select(QuotaCounter.used).where(
            QuotaCounter.scope == lim.scope,
            QuotaCounter.key == lim.key,
            QuotaCounter.metric == lim.metric,
            QuotaCounter.period == lim.period,
        )
    )

    def part(p: wording.Piece) -> WordingPart:
        w = saved.get(p.id)
        if w is None or w.original != p.text:
            w, state = Worded(original=p.text), "new" if p.id in safe else "private"
        else:
            state = "improved" if w.improved else "kept"
        title = p.about.split(": ", 1)[-1]
        return WordingPart(id=p.id, title=title, state=state, **w.model_dump())  # type: ignore[arg-type]

    key = coach.wording_key(ctx.user_id)
    waiting = queue.waiting(db, [key]).get(key)
    has_site = bool(candidate_profile.read(db, ctx.user_id).about.portfolio)
    return WordingOut(
        status=row.status if row else "ready",  # type: ignore[arg-type]
        error=row.error if row else "",
        waiting=WaitingOut.model_validate(waiting, from_attributes=True) if waiting else None,
        parts=[part(p) for p in found],
        used=used or 0,
        limit=lim.limit,
        websites=coach.websites_agreed(db, ctx.user_id) if has_site else None,
    )


@router.get("/cv-maker/wording", response_model=WordingOut)
def read_wording(ctx: Candidate, db: DB) -> WordingOut:
    return _wording_out(db, ctx)


@router.post("/cv-maker/wording", response_model=WordingOut, status_code=status.HTTP_202_ACCEPTED)
def improve_my_wording(body: ImproveIn, ctx: Candidate, db: DB) -> WordingOut:
    """Ask AI for better words for every part that is new or has changed."""
    db.execute(insert(CVWording).values(user_id=ctx.user_id).on_conflict_do_nothing())
    row = db.get(CVWording, ctx.user_id, with_for_update=True, populate_existing=True)
    assert row is not None
    if row.status in ("pending", "processing"):
        return _wording_out(db, ctx)
    if not coach.to_improve(coach.safe_pieces(db, ctx.user_id)[1], coach.saved_words(row)):
        raise conflict("There's nothing new to improve. Change or add something first.")
    renew_cv_consent(db, ctx.user_id, body.cv_consent)
    limit = [quotas.cv_wording_limit(str(ctx.user_id))]
    quotas.consume(limit)
    try:
        row.status, row.error = "pending", ""
        queue.enqueue(
            db,
            coach.IMPROVE,
            {"user_id": str(ctx.user_id)},
            dedupe_key=coach.wording_key(ctx.user_id),
        )
        db.commit()
    except Exception:
        quotas.refund(limit)
        raise
    return _wording_out(db, ctx)


@router.patch("/cv-maker/wording", response_model=WordingOut)
def choose_words(body: WordingPatch, ctx: Candidate, db: DB) -> WordingOut:
    """Use their own words for a part, the improved ones, or their own change to those."""
    row = db.get(CVWording, ctx.user_id, with_for_update=True, populate_existing=True)
    saved = coach.saved_words(row)
    said = {p.id: p.text for p in coach.safe_pieces(db, ctx.user_id)[0]}
    w = saved.get(body.id)
    if row is None or w is None or said.get(body.id) != w.original:
        raise conflict("This part has changed. Load the page again to see it.")
    text = "" if body.text == w.improved else body.text
    changed = w.model_copy(update={"own": body.own, "text": text})
    row.parts = {**row.parts, body.id: changed.model_dump()}
    return _wording_out(db, ctx)


@router.put("/cv-maker/websites", response_model=WordingOut)
def let_ai_see_my_website(body: WebsitesIn, ctx: Candidate, db: DB) -> WordingOut:
    account = db.get(Profile, ctx.user_id, with_for_update=True)
    assert account is not None
    if body.agreed != (account.websites_agreed_at is not None):
        account.websites_agreed_at = datetime.now(UTC) if body.agreed else None
    return _wording_out(db, ctx)
