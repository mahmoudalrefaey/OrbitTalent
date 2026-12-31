"""The copy of their data that a person can download: a ZIP with their files and JSON."""

import json
import tempfile
import zipfile
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import IO, Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Assessment,
    CVDocument,
    CVWording,
    Job,
    JobCriteria,
    Membership,
    Profile,
    QuotaCounter,
    TailoredCV,
    Workspace,
)
from app.services import candidate_profile
from app.services.storage import Storage, StorageNotFound

FILENAME = "orbit-talent-data.zip"
# Up to this size the ZIP stays in memory; a bigger one moves to a temporary file.
IN_MEMORY = 2 * 1024 * 1024
CHUNK = 64 * 1024

ACCOUNT = ("user_id", "email", "name", "account_type", "created_at")
CV = ("id", "label", "filename", "size_bytes", "derived_from_id", "text", "made", "created_at")
ASSESSMENT = (
    "id", "cv_document_id", "parent_id", "job_title", "jd_text", "status", "criteria", "match_pct",
    "fit_score", "coverage", "keywords", "quick", "review", "created_at", "completed_at",
)  # fmt: skip
TAILORED = ("id", "assessment_id", "source_document_id", "status", "created_at")
EDIT = ("original", "proposed", "text", "reason", "requirement", "status")
ROLE = ("id", "title", "jd_text", "status", "created_at")
CRITERIA = (
    "required_skills", "preferred_skills", "min_years", "must_haves", "weights", "geo_allow",
    "geo_block", "min_degree", "preferred_universities", "min_experience", "max_experience",
    "ranking_weights",
)  # fmt: skip


def _pick(row: Any, fields: tuple[str, ...]) -> dict[str, Any]:
    return {f: getattr(row, f) for f in fields}


def _add(z: zipfile.ZipFile, name: str, data: Any) -> None:
    z.writestr(name, json.dumps(data, ensure_ascii=False, indent=2, default=str))


def _account(db: Session, profile: Profile) -> dict[str, Any]:
    used = db.execute(
        select(QuotaCounter.metric, QuotaCounter.period, QuotaCounter.used)
        .where(QuotaCounter.scope == "user", QuotaCounter.key == str(profile.user_id))
        .order_by(QuotaCounter.period, QuotaCounter.metric)
    )
    return {
        **_pick(profile, ACCOUNT),
        "agreed_to_privacy_policy_at": profile.cv_consent_at,
        "agreed_to_privacy_policy_version": profile.cv_consent_version,
        **(
            {
                "website_address_for_ai_agreed_at": profile.websites_agreed_at,
                "about_you_finished_at": profile.about_done_at,
                "welcome_seen_at": profile.welcomed_at,
                "guide_hidden_at": profile.guide_hidden_at,
            }
            if profile.account_type == "candidate"
            else {}
        ),
        "usage": [dict(r._mapping) for r in used],
    }


def _job_seeker(db: Session, storage: Storage, profile: Profile, z: zipfile.ZipFile) -> list[str]:
    mine = profile.user_id
    _add(z, "account.json", _account(db, profile))
    saved = candidate_profile.read(db, mine).model_dump()
    _add(z, "profile.json", {**saved, "sharing": candidate_profile.sharing(db, mine).model_dump()})
    if wording := db.get(CVWording, mine):
        _add(z, "cv-wording.json", wording.parts)
    docs = db.scalars(
        select(CVDocument).where(CVDocument.user_id == mine).order_by(CVDocument.id)
    ).all()
    _add(z, "cvs.json", [_pick(d, CV) for d in docs])
    assessments = db.scalars(
        select(Assessment).where(Assessment.user_id == mine).order_by(Assessment.id)
    )
    _add(z, "assessments.json", [_pick(a, ASSESSMENT) for a in assessments])
    tailored = db.scalars(
        select(TailoredCV).where(TailoredCV.user_id == mine).order_by(TailoredCV.id)
    )
    _add(
        z,
        "tailored.json",
        [
            {**_pick(t, TAILORED), "changes": [{f: e.get(f) for f in EDIT} for e in t.edits]}
            for t in tailored
        ],
    )
    photo = candidate_profile.photo_path(db, mine)
    notes = [
        "profile.json - what you saved in your profile",
        *(["cv-wording.json - the better words AI suggested for your CV"] if wording else []),
        "cvs/ - your CV files, as you uploaded or saved them",
        "cvs.json - the names you gave them, the text we read from them, and what you chose for "
        "the ones made here",
        "assessments.json - the jobs you compared them with, and the results",
        "tailored.json - the changes we suggested and what you decided",
    ]
    if photo:
        try:
            z.writestr("photo.jpg", storage.get(photo), zipfile.ZIP_STORED)
            notes.append("photo.jpg - your profile photo")
        except StorageNotFound:
            notes.append("Not included, because the file is missing: your profile photo")
    for d in docs:
        try:
            # PDF and DOCX files are compressed already.
            z.writestr(f"cvs/{d.id}-{d.filename}", storage.get(d.storage_path), zipfile.ZIP_STORED)
        except StorageNotFound:
            notes.append(f"Not included, because the file is missing: {d.filename}")
    return notes


def _hiring_team(db: Session, profile: Profile, z: zipfile.ZipFile) -> list[str]:
    company = db.execute(
        select(Workspace.id, Workspace.name, Membership.role)
        .join(Membership, Membership.workspace_id == Workspace.id)
        .where(Workspace.id == profile.default_workspace_id, Membership.user_id == profile.user_id)
    ).first()
    _add(
        z,
        "account.json",
        {
            **_account(db, profile),
            "job_title": profile.job_title,
            "company": company.name if company else None,
            "access": company.role if company else None,
        },
    )
    rows = db.execute(
        select(Job, JobCriteria)
        .outerjoin(JobCriteria, JobCriteria.job_id == Job.id)
        .where(Job.workspace_id == (company.id if company else None))
        .order_by(Job.id)
    )
    _add(
        z,
        "roles.json",
        [{**_pick(j, ROLE), "criteria": _pick(c, CRITERIA) if c else None} for j, c in rows],
    )
    return [
        "roles.json - the roles you set up and what you look for in each",
        "Not included: the CVs you uploaded and their results, because they're other people's data",
    ]


def build(db: Session, storage: Storage, profile: Profile) -> tuple[IO[bytes], int]:
    """The ZIP, ready to read from the start, and its size."""
    out = tempfile.SpooledTemporaryFile(max_size=IN_MEMORY)  # noqa: SIM115 - chunks() closes it
    try:
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
            if profile.account_type == "hr":
                notes = _hiring_team(db, profile, z)
            else:
                notes = _job_seeker(db, storage, profile, z)
            lines = [
                f"Your Orbit Talent data, {datetime.now(UTC):%d %B %Y}",
                "",
                "account.json - your account details and how much you've used",
                *notes,
                "",
                "The .json files open in any text editor. Questions? hello@orbit-talent.com",
            ]
            z.writestr("READ ME.txt", "\r\n".join(lines))
        size = out.tell()
        out.seek(0)
    except BaseException:
        out.close()
        raise
    return out, size


def chunks(file: IO[bytes]) -> Iterator[bytes]:
    with file:
        while part := file.read(CHUNK):
            yield part
