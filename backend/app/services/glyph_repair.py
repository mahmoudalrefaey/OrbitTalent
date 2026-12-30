"""Correct text saved before private symbols were understood (see app/core/glyphs.py)."""

import logging

from sqlalchemy import String, Text, cast, select, update
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Session

from app.core import glyphs
from app.models import Base, CVDocument
from app.services.storage import Storage, StorageNotFound

log = logging.getLogger(__name__)

# The same range as glyphs.PRIVATE's first part, for Postgres.
_FIND = "[\ue000-\uf8ff]"


def _uses_inter(data: bytes) -> bool:
    import pymupdf

    try:
        with pymupdf.open(stream=data, filetype="pdf") as doc:
            return any(glyphs.is_inter(f[3]) for page in doc for f in page.get_fonts(full=True))
    except Exception:  # an unreadable file tells us nothing about its font
        return False


def repair(db: Session, storage: Storage, *, apply: bool) -> int:
    """Correct every saved text with private symbols and return how many rows that was.

    The codes mean something only in the CV's own font, so Inter's meanings are used just for
    the person or workspace that has a CV made with Inter."""
    owners: set[tuple[str, object]] = set()
    docs = db.execute(
        select(CVDocument.storage_path, CVDocument.user_id, CVDocument.workspace_id).where(
            CVDocument.kind == "pdf", CVDocument.text.op("~")(_FIND)
        )
    ).all()
    for path, user_id, workspace_id in docs:
        try:
            data = storage.get(path)
        except StorageNotFound:
            continue
        if _uses_inter(data):
            owners.add(("user_id", user_id) if user_id else ("workspace_id", workspace_id))

    rows = 0
    for table in Base.metadata.sorted_tables:
        owned = [c for c in ("user_id", "workspace_id") if c in table.c]
        texts = [
            c for c in table.c if isinstance(c.type, (String, Text, JSONB)) and c.computed is None
        ]
        if not owned or not texts:
            continue
        keys = list(table.primary_key.columns)
        changes: dict[tuple, dict[str, object]] = {}
        for col in texts:
            found = db.execute(
                select(*keys, *(table.c[c] for c in owned), col.label("value")).where(
                    cast(col, Text).op("~")(_FIND)
                )
            ).all()
            for row in found:
                key = tuple(row[: len(keys)])
                who = zip(owned, row[len(keys) : -1], strict=True)
                font = "Inter" if any(w in owners for w in who) else ""
                changes.setdefault(key, {})[col.name] = glyphs.mend(row[-1], font)
        rows += len(changes)
        if not apply:
            continue
        for key, values in changes.items():
            if "updated_at" in table.c:
                values["updated_at"] = table.c.updated_at  # nothing the person did
            db.execute(
                update(table)
                .where(*(k == v for k, v in zip(keys, key, strict=True)))
                .values(values)
            )
    return rows
