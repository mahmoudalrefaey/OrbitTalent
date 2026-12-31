# Orbit Talent API

FastAPI backend for Orbit Talent: HR CV screening plus the candidate CV coach.
Supabase provides Postgres, Auth and Storage; this API is the only thing that touches the data.

## Local development

Prerequisites: Docker Desktop (running), [uv](https://docs.astral.sh/uv/), Node (for `npx`).

```sh
# From the repo root: start local Supabase (Postgres, Auth, Storage, Mailpit, Studio)
npx supabase start

cd backend
cp .env.example .env          # then paste SECRET_KEY from `npx supabase status`
uv sync
uv run alembic upgrade head   # create/upgrade the schema
uv run python -m app.cli setup-storage    # private `cvs` bucket (once)
uv run python -m app.cli configure-worker --url http://host.docker.internal:8000/internal/worker
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

`configure-worker` needs `WORKER_SECRET` in `.env` (any random string of 32+ characters). It
enables pg_net and pg_cron and points Supabase's wake-up hook at the API. Without it, run
queued work by hand with `uv run python -m app.cli drain`.

The API contract lives in `openapi.json`. After changing a request or response model, run
`uv run python -m app.cli export-openapi` and regenerate the frontend's types (see
`frontend/README.md`). A test fails if the committed file is stale. Response models inherit from
`app.schemas.base.Out`, which marks fields with defaults as required in the contract.

- API docs: http://localhost:8000/docs (disabled in production)
- Supabase Studio: http://127.0.0.1:54323 · Mailpit (local email inbox): http://127.0.0.1:54324

## Tests

```sh
uv run ruff check . && uv run ruff format --check .
uv run pytest -W error
```

Tests use their own database (`orbittalent_test` on the local Supabase Postgres, or
`TEST_DATABASE_URL`) and their own signing key, so they never depend on your `.env`.

The end-to-end tests (`-m supabase`) run against the real local Supabase Auth and Storage when these
are set, and are skipped otherwise:

```sh
export OT_IT_SUPABASE_URL=http://127.0.0.1:54321
export OT_IT_SUPABASE_PUBLISHABLE_KEY=...   # PUBLISHABLE_KEY from `npx supabase status`
# The database has to be migrated, with `load-temp-mail` run, and CAPTCHA protection off.
export OT_IT_SUPABASE_SECRET_KEY=...        # SECRET_KEY from `npx supabase status`
uv run pytest -m supabase
```

Real Gemini calls are opt-in (they use your free-tier quota):

```sh
OT_IT_GEMINI=1 uv run pytest -m gemini   # reads GEMINI_API_KEY from backend/.env
```

## AI (Gemini)

- Each task has an ordered model list in settings (`MODELS_EXTRACT`, `MODELS_QUICK`,
  `MODELS_DEEP`). A busy, timed-out, rate-limited or retired model hands over to the next one;
  the model that answered is recorded in `usage_records`.
- If every model fails the API answers 503 and saves nothing. An AI failure is never turned
  into a score or a decision.
- Usage limits (per workspace, per user, global per day; extraction per minute) live in
  Postgres (`quota_counters`) and are refunded when a call fails.

## CV uploads and the work queue

- `POST /api/hr/jobs/{id}/candidates` (multipart `files`, at most 10 per request, 5 MB each,
  25 MB per request) answers `{created, rejected}`: each refused file gets its own reason.
- The type comes from the file's bytes, not its name: PDF or DOCX only. Old `.doc` and
  password-protected files get a clear message, DOCX archives are checked for zip bombs, and
  the same CV can't be added to one job twice.
- Files go to the private `cvs` bucket under `ws/<workspace id>/`. Uploads count against a
  monthly per-workspace quota that deleting CVs does not give back.
- Each upload queues a row in `jobs_queue`. An insert trigger has pg_net ping
  `POST /internal/worker` (HMAC-signed, 5-minute replay window), and pg_cron re-pings every
  minute while work is due. The worker claims rows with `FOR UPDATE SKIP LOCKED`, so the same
  container works on any host.
- Transient failures (Storage, Gemini) retry with backoff (30 s doubling, at most 15 min),
  up to 5 attempts. Then, or at once for unreadable files, the candidate is marked `failed`
  with a reason, and `POST /api/hr/candidates/{id}/retry` queues it again. A full AI quota
  postpones the job without using up an attempt.
- Parsing: pdfplumber (first 10 pages) or python-docx (body, tables, text boxes, headers).
  A PDF with almost no text, such as a scan, is refused with a message asking for a Word file
  or a PDF with selectable text. PDFs give Arabic backwards, so it is put back in reading
  order. The text is split into chunks by CV section for search and scoring.
- Deleting a candidate or a job removes the rows at once; a queued job deletes the files.

## Private details never reach the AI

`app/services/privacy.py` cleans every piece of CV text before it goes to Gemini: scoring and
coaching prompts, tailoring, and embeddings, for hiring teams and job seekers alike. The
name, email, phone, personal links, street address, date of birth, ID numbers, personal facts
(marital status, religion, nationality and so on) and the references section become labels
such as `[name]`. Job titles, employers, schools, dates, skills, city and country stay.

- It works with rules only, on English and Arabic CVs. Rules can miss a detail written in an
  unusual way; the privacy page says so.
- The stored CV, the keyword checks and what people see keep the real text.
- Scans are never sent, because a picture can't be cleaned first.
- Hiring-side search drops contact details and candidates' names from the query before it is
  embedded. The keyword search still uses them.
- `tests/test_privacy_ai.py` runs the whole product and fails if a known private detail
  reaches the AI. **Any new AI call that uses CV text must go through `Redactor`** and be
  added to that test.

## Scoring cascade

`app/services/cascade/` holds the engine as plain functions, shared with the CV coach.
`app/services/scoring.py` runs it for an HR candidate inside the queue job.

| Tier | What | Cost | Stops when |
| --- | --- | --- | --- |
| T0 | Required skills found in the CV (word boundaries, aliases such as k8s/Kubernetes) | free | under half the required skills appear (`filtered_out`) |
| T1 | Per requirement: embedding similarity and Postgres full-text rank, fused with RRF to pick evidence; coverage weighted by the job's weights | 1 embedding call | match below 30 % (`filtered_out`) |
| T2 | Gemini Flash-Lite quick score, ATS check and profile (location, years, education...) | 1 call | quick score below 70 |
| T3 | Gemini Flash deep evaluation: a yes/partial/no verdict per requirement, with evidence | 1 call | done |

- Overall score = 50 % T1 coverage + 50 % the latest model score (T3 if it ran, else T2).
- Filtered CVs keep stage `new`. Nothing is ever auto-rejected, and an AI failure retries
  and ends as `failed`, never as a score.
- Each step commits a checkpoint. LLM answers are cached per workspace and exact prompt, so
  retries and `POST /api/hr/jobs/{id}/rescore` don't pay twice (`cache_hit`).
- T1 similarity thresholds were measured on gemini-embedding-001 (`T1_SIM_FLOOR`,
  `T1_SIM_FULL`). Set `MODEL_PRICES_USD_PER_MTOK` to see paid-tier cost estimates; on the
  free tier the estimate is $0.
- `score_runs` keeps one row per tier per candidate (score, model, tokens, cached, cost).

## Pipeline and automation

- Stages follow the frontend's list. Any active stage can move to any other active stage or
  to hired/rejected/withdrawn. Rejected/withdrawn can be reopened; hired can only become
  withdrawn. Every change is a `stage_events` row with its reason, the person (or NULL for the
  system and automation) and the rule that caused it.
- `PATCH /api/hr/candidates/{id}/stage`, `GET .../history`, `PATCH /api/hr/candidates/{id}`
  (profile corrections only, never scores), and `POST /api/hr/candidates/bulk` (move_stage,
  reject, shortlist, export; skipped ids are returned).
- Automation rules (`/api/hr/automation-rules`) are validated on save: known fields and
  operators, typed values, real actions (`shortlist` is a real move). A rule's job must belong
  to the same workspace. They run after every CV finishes scoring, in priority order; the first
  rule that changes the stage wins, and hired/rejected/withdrawn candidates are never touched.
  A rule that can't apply is logged and skipped; it never fails scoring.

## Search, compare and insights

- `POST /api/hr/candidates/search`: with a `query`, candidates are ranked by RRF over two
  lists: chunk embedding similarity (HNSW index, same calibrated floor as T1) and Postgres
  full-text rank. Each hit has a `snippet`. If the query is only a person's name, or Gemini is
  unavailable or the allowance is used up, search answers with full text only
  (`mode: "keyword"`). Filters (job, skills,
  location, experience, education, score, stage, dates, salary, languages) apply in both
  modes; with no query the results are sorted by score (`mode: "filters"`).
- `GET /api/hr/candidates/compare?ids=1,2` (2 to 5) includes per-requirement coverage.
- `GET /api/hr/jobs/{id}/analytics` and `GET /api/hr/analytics/overview`. The funnel counts
  everyone who *reached* a stage (from stage history), so rejected candidates still count for
  earlier stages. Score buckets are 0-10 ... 90-100, with 100 in the last one.
- `GET /api/hr/jobs/{id}/analytics/export`: CSV. Cells starting with `= + - @`, tab or CR
  are prefixed with `'` so spreadsheets can't run them as formulas.

## Candidate CV coach

Job seekers (account type `candidate`) get their own area under `/api/me`. Nothing there has
a workspace, so no HR route can reach it (tested in `tests/test_coach.py`).

- **CVs**: `POST /api/me/cvs` (one PDF or DOCX, optional `label`), list, detail, rename,
  download (`/file`), delete, retry. Parsing runs on the work queue (`coach_parse`). Up to
  `COACH_MAX_CVS` CVs per person.
- **Assess**: `POST /api/me/assessments` with `cv_id`, `job_title` and the pasted `jd_text`
  (202). The worker (`coach_assess`) extracts the job's requirements with the same Gemini
  prompt as HR jobs, then runs the same engine: keyword check, per-requirement coverage with
  evidence (T1), a quick score with ATS issues (T2) and a coaching review: verdicts,
  strengths, gaps and prioritised recommendations. `fit_score` = half coverage, half review.
- **Tailor (text only)**: `POST /api/me/assessments/{id}/tailor` (202, `coach_tailor`).
  Gemini proposes rewrites of existing lines in the candidate's own file. Each change has a
  `reason` and the `requirement` it serves. Changes are never applied on their own:
  - A guardrail blocks any AI rewrite that adds a number or date the line doesn't have, a
    name the CV doesn't mention, or a job skill the CV doesn't show.
  - PDF: the change is dry-run in place (same font, size, colour, position and line
    spacing; PyMuPDF). If it doesn't fit, needs a missing glyph or would move other text,
    it is blocked with the reason.
  - DOCX: the text goes into the paragraph's existing run, so every style stays.
  - `PATCH /api/me/tailored/{id}/edits/{edit_id}` with `accept`, `reject`, `reset` or
    `edit` (the person's own text: guardrail findings become warnings, but it must still
    fit).
- **Preview**: `GET /api/me/tailored/{id}/preview?version=original|tailored` returns page
  sizes and highlight boxes per change; `/preview/{n}.png` is the page image. Highlights are
  drawn by the browser only.
- **Export**: `GET /api/me/tailored/{id}/export?format=pdf|docx`, with only the accepted
  changes. A Word CV becomes PDF through LibreOffice (in the Docker image); without it the
  API answers 503 and says so.
- **Re-assess**: `POST /api/me/tailored/{id}/reassess` saves the tailored file as a new CV
  version and assesses it against the same requirements, so the change in fit is like for
  like (`parent_fit_score`).
- **Freemium limits**: `QUOTA_COACH_ASSESSMENTS_PER_MONTH` (5, re-assessments count) and
  `QUOTA_COACH_TAILORINGS_PER_MONTH` (3; retrying a failed run is free), plus the daily AI
  allowance. `GET /api/me/coach/usage` shows them.

PyMuPDF is AGPL-3.0: fine while this repository is public. A closed-source launch needs
Artifex's commercial licence or a replacement.

## Devices

`GET /api/me/devices` lists where the person is signed in, read from Supabase's `auth.sessions`,
and `DELETE /api/me/devices/{id}` ends one of them. Both only ever touch the caller's own rows.
The browser gets the device's name and country, never the internet address. A device that was
signed out can keep working until its token runs out, at most an hour.

The country comes from `app/data/places.bin`, inside this server, so nobody's address is sent
anywhere. Without the file, or for an address it doesn't know, the website says "Unknown
location". To make it from a newer list, download `user-country-ipv4.csv` and
`user-country-ipv6.csv` from the `main/user-country` folder of
<https://github.com/sapics/ip-location-db> (public domain) and run:

```sh
uv run python -m app.cli build-places user-country-ipv4.csv user-country-ipv6.csv
```

## Messages from "Write to us"

`POST /api/contact` (signed out) and `POST /api/me/contact` (signed in) email a message to us
and answer 204 only when the mail service accepted it. Nothing is saved, and neither the text nor
the address reaches the logs. The only recipient is our own mailbox, and the typed address is
never sent a copy, so the form can't be used to email other people. A hidden field stops simple
robots, and `QUOTA_CONTACT_*` sets the daily limits. Without `BREVO_API_KEY`, development sends
to Mailpit and production answers that it couldn't send.

Brevo ends an API key that hasn't been used for 90 days. Every Monday a pg_cron job
(`orbittalent-mail-check`, set by `configure-worker`) queues the same call in Brevo's test mode,
which sends nothing. It also shows a problem early: a failure is logged as `mail_check`.

## Deleting an account

`DELETE /api/me/account` works for job seekers and hiring teams, and hard-deletes everything
they own: CVs, chunks and vectors, results, cached AI answers, usage, counters, the profile and
the Supabase sign-in; for a hiring team also the workspace and its jobs (unless other people
still use that workspace). If the sign-in can't be deleted, nothing is (503). Files are removed
by the worker.

Being signed in isn't enough. The access token must come from a session that began in the last
10 minutes with a code or link from the person's email (`"otp"` in the token's `amr` claim);
otherwise the answer is 403. The website asks Supabase to email the code, exchanges it for such
a session, and uses that session for this one call only.

The same person can't join again for 7 days, so deleting never resets the free limits.
`deleted_accounts` keeps a keyed hash of the inbox and one of the user id; the worker removes them
when the 7 days are over. An address someone changed away from waits in the same way. Until then
the API answers 410 with `X-Rejoin-From` instead of creating a profile. That also stops a second
device, whose token stays valid for up to an hour, from bringing the account back.

## Joining

Migration 0014 holds the rules, because Supabase creates accounts before this API hears of them.

- **One account per inbox.** `ot_private.email_key` decides which addresses are the same inbox.
  Accounts are looked up in Supabase's own `auth.users`, never in `profiles`: someone who
  confirmed their email and didn't choose a side has an account and no profile. Supabase asks
  before it creates an account (`before_user_created`) and a trigger covers changing the email.
  The API checks again when a profile is made.
- **Nothing typed before the email is confirmed is trusted**, because anyone can type someone
  else's address. The password sent with a sign-up is dropped when the email is confirmed. The
  website then asks for the name, password, side and agreement (`needs_password` in `/api/me`).
- **Temporary email addresses are refused.** `app/data/temp_mail_domains.txt` is the blocklist of
  <https://github.com/disposable-email-domains/disposable-email-domains> (public domain, copied on
  2026-12-31). To update it, replace the file with a newer `disposable_email_blocklist.conf`,
  run the tests, which check that no real provider is on it, and run
  `uv run python -m app.cli load-temp-mail`.

## How access works

- The browser signs in with Supabase Auth and sends `Authorization: Bearer <access token>`.
- The API verifies the token against the project's published signing keys (asymmetric only).
- `app_metadata.account_type` (`hr` or `candidate`) decides which half of the API a user may
  call. It is set once, by `POST /api/me/account-type`, after the person's email is confirmed.
- A job seeker's agreement to how their CV is used comes with that choice: the date of the
  privacy notice they saw (`cv_consent`) and the server's own time, saved in `profiles`. A new
  job seeker can't get an account type through the API without it.
- HR routes depend on `require_hr` and are scoped to the caller's workspace; candidate routes
  depend on `require_candidate` and are scoped to the caller's user id (`app/tenancy.py`).
- Every table has row-level security on and no grants for Supabase's `anon`/`authenticated`
  roles, so the public Supabase API can't read it. `tests/test_schema_security.py` enforces this.
