# OrbitTalent API

FastAPI backend for OrbitTalent: HR CV screening plus the candidate CV coach.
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
uv run uvicorn app.main:app --reload --port 8000
```

- API docs: http://localhost:8000/docs (disabled in production)
- Supabase Studio: http://127.0.0.1:54323 · Mailpit (local email inbox): http://127.0.0.1:54324

## Tests

```sh
uv run ruff check . && uv run ruff format --check .
uv run pytest -W error
```

Tests use their own database (`orbittalent_test` on the local Supabase Postgres, or
`TEST_DATABASE_URL`) and their own signing key, so they never depend on your `.env`.

The end-to-end login tests (`-m supabase`) run against the real local Supabase Auth when these
are set, and are skipped otherwise:

```sh
export OT_IT_SUPABASE_URL=http://127.0.0.1:54321
export OT_IT_SUPABASE_PUBLISHABLE_KEY=...   # PUBLISHABLE_KEY from `npx supabase status`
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

## How access works

- The browser signs in with Supabase Auth and sends `Authorization: Bearer <access token>`.
- The API verifies the token against the project's published signing keys (asymmetric only).
- `app_metadata.account_type` (`hr` or `candidate`) decides which half of the API a user may
  call. It is set once: at signup by a database trigger, or later via `POST /api/me/account-type`.
- HR routes depend on `require_hr` and are scoped to the caller's workspace; candidate routes
  depend on `require_candidate` and are scoped to the caller's user id (`app/tenancy.py`).
- Every table has row-level security on and no grants for Supabase's `anon`/`authenticated`
  roles, so the public Supabase API can't read it. `tests/test_schema_security.py` enforces this.
