"""Log setup (audit PERF-12): the app's own loggers write one line per event to stdout.

Production writes JSON lines with a `severity` field, which Cloud Logging (and most hosts'
log viewers) parse into levels. Development writes plain text.
"""

import json
import logging
import sys
from datetime import UTC, datetime


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(),
            "severity": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            entry["exception"] = self.formatException(record.exc_info)
        return json.dumps(entry, ensure_ascii=False)


def configure_logging(*, json_lines: bool, level: str = "INFO") -> None:
    logger = logging.getLogger("app")
    if getattr(logger, "_orbittalent_configured", False):
        return
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(
        JsonFormatter()
        if json_lines
        else logging.Formatter("%(asctime)s %(levelname)-7s %(name)s: %(message)s")
    )
    logger.addHandler(handler)
    logger.setLevel(level)
    logger.propagate = False  # uvicorn's own handlers would print it twice
    logger._orbittalent_configured = True  # type: ignore[attr-defined]
