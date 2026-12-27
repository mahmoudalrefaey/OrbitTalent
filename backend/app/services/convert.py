"""DOCX -> PDF with LibreOffice (headless). Installed in the Docker image."""

import shutil
import subprocess
import tempfile
from pathlib import Path

TIMEOUT_S = 60


class ConverterMissing(RuntimeError):
    pass


def soffice() -> str | None:
    return shutil.which("soffice") or shutil.which("libreoffice")


def docx_to_pdf(data: bytes) -> bytes:
    exe = soffice()
    if exe is None:
        raise ConverterMissing("The document converter (LibreOffice) isn't installed here.")
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "cv.docx"
        src.write_bytes(data)
        profile = Path(tmp) / "profile"
        # A private profile per call: parallel conversions don't fight over one.
        subprocess.run(  # noqa: S603 - fixed executable and arguments, no shell
            [
                exe,
                f"-env:UserInstallation=file:///{profile.as_posix().lstrip('/')}",
                "--headless",
                "--norestore",
                "--convert-to",
                "pdf",
                "--outdir",
                tmp,
                str(src),
            ],
            check=True,
            timeout=TIMEOUT_S,
            capture_output=True,
        )
        return (Path(tmp) / "cv.pdf").read_bytes()
