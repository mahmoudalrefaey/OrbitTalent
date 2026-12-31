"""Turn a stored CV file into text and searchable chunks. Shared by HR and the CV coach."""

import logging

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import CVChunk, CVDocument
from app.schemas.cv_maker import Made
from app.services import cv_maker, parsing
from app.services.queue import Permanent
from app.services.storage import Storage, StorageNotFound

log = logging.getLogger(__name__)

SCAN_REFUSED = (
    "This PDF is a picture or a scan, so we can't read its text. Upload a Word file, or a PDF "
    "where you can select the text with your mouse."
)


def parse_document(db: Session, doc: CVDocument, *, storage: Storage) -> None:
    """Fill doc.text and its chunks. Raises Permanent for files that can never be read, and
    lets transient errors propagate (retried).

    A scan is refused: only an AI could read it, and the picture would show it the person's
    name and contact details, which never leave the server (see `privacy`)."""
    s = get_settings()
    try:
        data = storage.get(doc.storage_path)
    except StorageNotFound as exc:
        raise Permanent("The uploaded file is missing. Please upload it again.") from exc

    try:
        kind = parsing.sniff(data)
        extracted = parsing.extract(data, kind, max_pages=s.pdf_max_pages)
    except parsing.UnsupportedFile as exc:
        raise Permanent(str(exc)) from exc

    text = extracted.text
    if doc.made:  # made here, so every word is known already
        text = cv_maker.as_text(Made.model_validate(doc.made).content)
    if not parsing.has_readable_text(text):
        if kind != "pdf":
            raise Permanent(
                "This Word file has almost no text (it may be mostly pictures). Upload one "
                "where you can select the text with your mouse."
            )
        raise Permanent(SCAN_REFUSED)

    doc.kind = kind
    doc.text = text
    doc.text_source = "extracted"
    doc.page_count = extracted.page_count
    doc.parse_status = "parsed"
    doc.parse_error = ""
    db.execute(delete(CVChunk).where(CVChunk.document_id == doc.id))
    for c in parsing.chunk(text):
        db.add(
            CVChunk(
                document_id=doc.id,
                workspace_id=doc.workspace_id,
                user_id=doc.user_id,
                position=c.position,
                section=c.section,
                text=c.text,
            )
        )
    db.flush()
