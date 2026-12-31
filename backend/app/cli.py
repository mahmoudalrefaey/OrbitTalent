"""Operator commands.

  uv run python -m app.cli setup-storage            create/update the private CV bucket
  uv run python -m app.cli configure-worker --url URL
                                                    point Supabase's wake-up hook at the API
  uv run python -m app.cli drain                    run queued work now (no wake-up needed)
  uv run python -m app.cli repair-symbols [--apply]
                                                    correct saved text that shows empty boxes;
                                                    without --apply it only counts the rows
  uv run python -m app.cli build-places IPV4.csv IPV6.csv
                                                    pack a newer list of countries for Devices
                                                    (see README) into app/data/places.bin
  uv run python -m app.cli load-temp-mail           copy app/data/temp_mail_domains.txt into the
                                                    database, which refuses those addresses
  uv run python -m app.cli export-openapi           write openapi.json, the contract the
                                                    frontend's types are generated from

configure-worker needs WORKER_SECRET (same value the API runs with) and connects to
DATABASE_URL. For local development the API runs on the host, so Supabase's database
container reaches it at http://host.docker.internal:8000/internal/worker.
"""

import argparse
import csv
import json
import sys
from pathlib import Path

from sqlalchemy import create_engine, text

from app.core.config import get_settings
from app.services.storage import JPEG_MIME, MIME_BY_KIND, get_supabase_storage

CRON_JOB = "orbittalent-worker"
MAIL_CHECK_JOB = "orbittalent-mail-check"
MAIL_CHECK_SQL = """
INSERT INTO public.jobs_queue (kind, payload, dedupe_key)
VALUES ('mail_check', '{}', 'mail_check') ON CONFLICT DO NOTHING
"""
OPENAPI_PATH = Path(__file__).resolve().parents[1] / "openapi.json"
TEMP_MAIL_PATH = Path(__file__).resolve().parent / "data" / "temp_mail_domains.txt"


def openapi_text() -> str:
    """The API contract as committed in backend/openapi.json (stable formatting)."""
    from app.main import create_app

    return json.dumps(create_app().openapi(), indent=2, ensure_ascii=False) + "\n"


def export_openapi(out: Path) -> None:
    out.write_text(openapi_text(), encoding="utf-8", newline="\n")
    print(f"wrote {out}")


def setup_storage() -> None:
    s = get_settings()
    if not s.supabase_secret_key.get_secret_value():
        sys.exit("SUPABASE_SECRET_KEY is not set.")
    result = get_supabase_storage().ensure_bucket(
        file_size_limit=s.upload_max_file_bytes,
        allowed_mime_types=sorted({*MIME_BY_KIND.values(), JPEG_MIME}),
    )
    print(f"bucket '{s.storage_bucket}': {result}")


def configure_worker(url: str) -> None:
    s = get_settings()
    secret = s.worker_secret.get_secret_value()
    if len(secret) < 32:
        sys.exit("Set WORKER_SECRET to a random value of at least 32 characters first.")
    engine = create_engine(s.database_url.replace("postgresql://", "postgresql+psycopg://", 1))
    try:
        with engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions"))
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions"))
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS pg_cron"))
            for key, value in (("worker_url", url), ("worker_secret", secret)):
                conn.execute(
                    text(
                        "INSERT INTO ot_private.settings (key, value) VALUES (:k, :v) "
                        "ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value"
                    ),
                    {"k": key, "v": value},
                )
            # Named jobs are replaced when scheduled again, so this is safe to re-run.
            conn.execute(
                text("SELECT cron.schedule(:name, '* * * * *', :cmd)"),
                {"name": CRON_JOB, "cmd": "SELECT ot_private.wake_worker(true)"},
            )
            # Mondays: keeps the mail key in use, and logs an error if messages can't be sent.
            conn.execute(
                text("SELECT cron.schedule(:name, '0 6 * * 1', :cmd)"),
                {"name": MAIL_CHECK_JOB, "cmd": MAIL_CHECK_SQL},
            )
    finally:
        engine.dispose()
    print(f"worker wake-up -> {url} (on enqueue, and every minute while work is due)")


def drain() -> None:
    from app.services import worker
    from app.services.ai.gemini import get_llm
    from app.services.storage import get_storage
    from app.services.worker_deps import WorkerDeps

    total = 0
    while True:
        n, more = worker.drain(WorkerDeps(storage=get_storage(), llm=get_llm()), budget_s=60)
        total += n
        if not more:
            break
    print(f"ran {total} job(s)")


def repair_symbols(apply: bool) -> None:
    from app.core.db import get_sessionmaker
    from app.services.glyph_repair import repair
    from app.services.storage import get_storage

    with get_sessionmaker()() as db:
        rows = repair(db, get_storage(), apply=apply)
        db.commit()
    print(f"{'corrected' if apply else 'would correct'} {rows} row(s)")


def build_places(v4: Path, v6: Path) -> None:
    from app.services import places

    with v4.open(encoding="ascii", newline="") as a, v6.open(encoding="ascii", newline="") as b:
        packed = places.pack(csv.reader(a), csv.reader(b))
    places.PLACES_PATH.parent.mkdir(exist_ok=True)
    places.PLACES_PATH.write_bytes(packed)
    table = places.Places.load(packed)
    print(
        f"wrote {places.PLACES_PATH.name}: {len(packed) / 1e6:.1f} MB, "
        f"{len(table.v4_starts)} IPv4 and {len(table.v6_starts)} IPv6 ranges"
    )


def temp_mail_domains() -> set[str]:
    return set(TEMP_MAIL_PATH.read_text(encoding="ascii").split())


def load_temp_mail() -> None:
    """Replace the database's list of temporary email domains with the one in the file."""
    from app.core.db import get_sessionmaker

    domains = sorted(temp_mail_domains())
    with get_sessionmaker()() as db, db.begin():
        db.execute(text("DELETE FROM ot_private.temp_mail_domains"))
        db.execute(
            text("INSERT INTO ot_private.temp_mail_domains SELECT unnest(CAST(:d AS text[]))"),
            {"d": domains},
        )
    print(f"{len(domains)} temporary email domains are refused at sign-up")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("setup-storage")
    cw = sub.add_parser("configure-worker")
    cw.add_argument("--url", required=True, help="Public URL of POST /internal/worker")
    sub.add_parser("drain")
    rs = sub.add_parser("repair-symbols")
    rs.add_argument("--apply", action="store_true", help="Save the corrections")
    bp = sub.add_parser("build-places")
    bp.add_argument("ipv4", type=Path)
    bp.add_argument("ipv6", type=Path)
    sub.add_parser("load-temp-mail")
    eo = sub.add_parser("export-openapi")
    eo.add_argument("--out", type=Path, default=OPENAPI_PATH)
    args = parser.parse_args(argv)
    if args.cmd == "setup-storage":
        setup_storage()
    elif args.cmd == "configure-worker":
        configure_worker(args.url)
    elif args.cmd == "export-openapi":
        export_openapi(args.out)
    elif args.cmd == "build-places":
        build_places(args.ipv4, args.ipv6)
    elif args.cmd == "load-temp-mail":
        load_temp_mail()
    elif args.cmd == "repair-symbols":
        repair_symbols(args.apply)
    else:
        drain()


if __name__ == "__main__":
    main()
