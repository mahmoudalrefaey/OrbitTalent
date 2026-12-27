<p align="center">
  <img src="frontend/src/assets/logo-full.png" alt="OrbitTalent" width="420" />
</p>

<p align="center">
  CV screening for hiring teams, and a personal CV coach for job seekers.<br />
  <a href="https://orbit-talent.com">orbit-talent.com</a> · <a href="mailto:hello@orbit-talent.com">hello@orbit-talent.com</a>
</p>

---

## What it is

OrbitTalent is a SaaS with two sides that never share data.

**For hiring teams** (`/app`):
- Create a role and paste the job description. The AI proposes criteria (required and preferred
  skills, experience, must-haves), and nothing is saved until you review it.
- Upload CVs (PDF or DOCX). Each one is scored against the role, with evidence quoted from the CV
  for every requirement and a plain-language summary.
- Move people through hiring stages, with full history, bulk actions and automation rules
  ("reject when a required skill is missing", "move to screening above 70").
- Search everyone you've received (semantic and keyword), compare candidates side by side, read
  the role's insights (funnel, score spread, skill gaps) and export CSV.

**For job seekers** (`/me`):
- Upload your CV and paste a job you're interested in. You get a fit score, what lines up, the
  gaps, and concrete recommendations.
- Tailor the CV. The AI proposes text-only edits to your own file, highlighted on a preview, each
  with its reason. You accept, reject or reword each one, then download a PDF (or DOCX) in your
  original layout. It never invents employers, titles, dates, skills or numbers: a checker blocks
  any edit that adds something the source CV doesn't contain.
- Re-check your fit with the tailored version, or delete your account and everything in it.

A job seeker's CV is never visible to any hiring team. There's no job board and no "apply" step.

**Business model (planned):** hiring teams pay a subscription per workspace; job seekers get a
few free assessments and tailorings a month. The monthly quota counters that billing will use are
already in place.

## How scoring works

Each CV goes through a cascade, cheapest step first, so the AI only runs where it's worth it:

1. **T0 keyword gate:** required skills, matched on word boundaries and common aliases.
2. **T1 hybrid match:** each requirement is compared with the CV's sections using embeddings
   (pgvector) and Postgres full-text search, fused into a coverage score with quoted evidence.
3. **T2 quick review:** a fast Gemini model scores the CV.
4. **T3 deep review:** a stronger model checks every requirement, for the best candidates only.

If the AI is unavailable, the CV waits and is retried. It's never given a made-up score and never
rejected because of an AI error. The same engine scores a job seeker's CV against a pasted job.

## Architecture

```
Browser (React on Cloudflare Pages)
  ├─ supabase-js ─── sign-up, email confirmation, sign-in
  └─ fetch + Bearer JWT ──> FastAPI (one Docker container)
                              ├─ /api/hr/*      hiring teams, scoped to their workspace
                              ├─ /api/me/*      job seekers, scoped to their own account
                              ├─ /internal/worker   signed wake-up calls from Supabase only
                              ├─ Supabase Postgres  (pgvector, full-text search, work queue)
                              ├─ Supabase Storage   (private CV bucket)
                              └─ Google Gemini      (criteria, embeddings, scoring, tailoring)
Supabase pg_net (on new work) + pg_cron (every minute) ──> /internal/worker
```

- Every read and write goes through the API, which scopes each query to its owner. Row-level
  security denies all direct access from the browser as a backstop.
- Background work (parsing, scoring, tailoring, file deletion) runs from a Postgres queue, so the
  container can scale to zero and run on any host.
- Account type (hiring team or job seeker) is set once at sign-up in protected Supabase metadata.
  Each type gets 403 on the other's API.

## Stack

| Part | Technology |
| --- | --- |
| API | Python 3.12, FastAPI, SQLAlchemy 2, Alembic, uv (`backend/`) |
| Data, sign-in, files | Supabase: Postgres with pgvector, Auth, Storage |
| Background work | Postgres queue, woken by pg_net and swept by pg_cron |
| AI | Google Gemini (structured JSON output, embeddings) |
| CV parsing and editing | pdfplumber, python-docx, PyMuPDF (PDF edits in place), LibreOffice (DOCX to PDF) |
| Web app | React 18, Vite 8, React Router 7, TanStack Query, Tailwind, Framer Motion, supabase-js (`frontend/`) |
| API contract | `backend/openapi.json`, with TypeScript types generated from it (`frontend/src/api/schema.d.ts`) |

## Repository

```
backend/     FastAPI app, migrations, tests, Dockerfile
frontend/    React web app
supabase/    local Supabase CLI config
docs/rebrand/DESIGN_SYSTEM.md   design tokens and components the frontend follows
.github/     CI for backend and frontend
```

Branches:
- `main`: the original V1 (single-tenant prototype).
- `rebrand/human-centered`: the frontend on its own (the redesign plus the v2 integration), with
  no backend changes.
- `backend-v2`: the complete v2, backend and frontend. This is the branch to merge into `main`.

## Running locally

You need Docker Desktop, [uv](https://docs.astral.sh/uv/) and Node 20.19+ or 22.12+.

1. Start Supabase and the API: see [backend/README.md](backend/README.md).
2. Start the web app: see [frontend/README.md](frontend/README.md).
3. Open http://localhost:5173.

Local Supabase never sends real email. Confirmation and password emails land in Mailpit at
http://127.0.0.1:54324.

## Checks

```sh
cd backend  && uv run ruff check . && uv run ruff format --check . && uv run pytest
cd frontend && npm run check:api && npx tsc --noEmit && npm run build
```

- Backend: 184 tests, plus 7 opt-in tests that call the real local Supabase and Gemini.
  They cover workspace and account isolation, the scoring cascade (golden set), the tailoring
  guardrail, the queue, quotas and input limits.
- CI runs all of the above on every change, plus `pip-audit`, `npm audit` and a Docker build.

## Security

What has been tested, against the running local stack as well as in the test suite:
- Forged, unsigned and wrongly signed tokens are rejected on every protected route.
- One workspace can't read or change another's jobs, candidates, rules, search results or
  analytics. A job seeker can't reach another job seeker's CVs, or the hiring side.
- The browser's public Supabase key can't read any table, call any function or list stored files.
- Uploads are typed from their bytes (PDF or DOCX only), size-limited, zip-bomb checked, and
  their filenames are cleaned. CSV exports neutralise spreadsheet formulas.
- Every request field has a length bound, and the whole request is capped at 25 MB.
- Security headers on the API, and a strict Content Security Policy for the web app.

Known limits:
- A deleted account's sign-in token stays valid until it expires (up to one hour).
- PyMuPDF is AGPL. That's fine while this repository is public; a closed-source launch needs its
  commercial license or a replacement.
- Gemini's free tier may use prompts for training. Switch to the paid tier before handling real
  candidates' CVs.

## Status

- Built and tested locally: accounts and workspaces, jobs and criteria, uploads and the queue,
  the scoring cascade, the hiring pipeline and automation, search, compare and insights, the
  job-seeker coach, and the frontend integration. A hardening pass followed.
- **Next: deploy.** Frontend on Cloudflare Pages at `orbit-talent.com`, the API container on
  Google Cloud Run (or any container host), a cloud Supabase project, and email from
  `hello@orbit-talent.com` through Brevo. Cloud Run is waiting on a payment card Google accepts.
  Nothing in the code depends on a particular host.
- Later: team invites and roles, billing, a demo mode, and frontend tests.
