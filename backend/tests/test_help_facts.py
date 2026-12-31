"""The numbers on the Help page are the ones the server enforces."""

import re
from pathlib import Path

from app.core.config import Settings

TEXT = Path(__file__).resolve().parents[2] / "frontend" / "src" / "pages" / "help" / "text.tsx"


def test_limits_match():
    line = re.search(r"export const LIMITS = \{(.*?)\}", TEXT.read_text(encoding="utf-8")).group(1)
    shown = {k: int(v) for k, v in re.findall(r"(\w+): (\d+)", line)}
    s = Settings(_env_file=None)
    assert shown == {
        "checks": s.quota_coach_assessments_per_month,
        "tailorings": s.quota_coach_tailorings_per_month,
        "improvements": s.quota_cv_wordings_per_month,
        "cvs": s.coach_max_cvs,
        "sizeMB": s.upload_max_file_bytes // 1024 // 1024,
        "pages": s.pdf_max_pages,
        "uploads": s.quota_workspace_cv_uploads_per_month,
        "atOnce": s.upload_max_files,
    }
