<p align="center">
  <img src="frontend/src/assets/logo-full.png" alt="OrbitTalent" width="420" />
</p>

<p align="center">
  CV screening for hiring teams, and a personal CV coach for job seekers.
</p>

---

## What it is

OrbitTalent has two sides that never share data.

**For hiring teams** (`/app`):
- Create a role, paste the job description, and review the criteria the AI proposes.
- Upload CVs (PDF or DOCX). Each one is scored against the role, with the evidence for every
  requirement and a plain-language summary.
- Move people through hiring stages, with history, bulk actions and automation rules.
- Search everyone you've received, compare candidates, read the role's insights and export CSV.

**For job seekers** (`/me`):
- Upload your CV and paste a job you're interested in. You get a fit score, what lines up, the
  gaps, and concrete recommendations.
- Tailor the CV: the AI proposes text-only edits to your own file, highlighted on a preview, each
  with the reason. You accept, reject or reword each one, then download a PDF (or DOCX) in your
  original layout. It never invents employers, titles, dates, skills or numbers.
- Re-check your fit with the tailored version, or delete your account and everything in it.

A job seeker's CV is never visible to any hiring team.

## How scoring works

Each CV goes through a cascade, cheapest step first, so the AI only runs where it's worth it:

1. **T0 keyword gate**: required skills, matched on word boundaries and common aliases.
2. **T1 hybrid match**: each requirement is compared with the CV's sections using embeddings
   (pgvector) and Postgres full-text search, fused into a coverage score with quoted evidence.
3. **T2 quick review**: a fast Gemini model scores the CV.
4. **T3 deep review**: a stronger model checks every requirement for the best candidates.

If the AI is unavailable, a CV waits and is retried. It's never given a made-up score or
rejected.

## Stack

| Part | Technology |
| --- | --- |
| API | Python 3.12, FastAPI, SQLAlchemy 2, Alembic (`backend/`) |
| Data, sign-in, files | Supabase: Postgres with pgvector, Auth, Storage |
| Background work | A Postgres queue, woken by pg_net and swept by pg_cron |
| AI | Google Gemini (structured JSON output, embeddings) |
| CV editing | PyMuPDF (PDF in place), python-docx, LibreOffice for DOCX to PDF |
| Web app | React 18, Vite, TanStack Query, Tailwind, supabase-js (`frontend/`) |

All data goes through the API, which scopes every query to its owner. Row-level security denies
direct browser access as a backstop.

## Repository

```
backend/    FastAPI app, migrations, tests, Dockerfile
frontend/   React web app
supabase/   local Supabase CLI config
docs/       product and design docs
reports/    the December 2026 audit and how v2 resolved it (V2_RESOLUTION.md)
legacy/     the V1 backend, kept for reference until launch
```

## Running locally

You need Docker Desktop, [uv](https://docs.astral.sh/uv/) and Node 20 or newer.

1. Start Supabase and the API: see [backend/README.md](backend/README.md).
2. Start the web app: see [frontend/README.md](frontend/README.md).
3. Open http://localhost:5173. Confirmation emails arrive in Mailpit at http://127.0.0.1:54324.

## Checks

```sh
cd backend && uv run ruff check . && uv run pytest
cd frontend && npx tsc --noEmit && npm run build
```

CI runs these on every change, plus a dependency audit and a Docker build.

## Status

Built and tested locally. Hosting is chosen at deploy time: the API is one container and
nothing in the code depends on a particular host.
