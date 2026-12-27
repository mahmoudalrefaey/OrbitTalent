# Test Results

Audit date: 2026-12-26 · Commit `b68e3b0` · Machine: Windows 11, Python 3.13.7 (project `.venv`), Node v26.13.1 / npm 11.20.0, PostgreSQL 17.6 (local service, session time zone `Africa/Cairo`).

## 1. Safety measures taken
- **No production or dev data touched.** All DB-backed tests and probes ran against a new database, `orbittalent_audit_test`, which I created on the local server for this audit. The dev database `orbittalent` was never connected to except to list database names. The suite and probes `DROP SCHEMA public CASCADE` **only** on the audit DB.
- **No live LLM calls.** `LLM_API_KEY` and `ANTHROPIC_API_KEY` were forced empty in every run. LLM behavior was exercised with in-process fakes.
- **No secrets exposed.** `.env` values were never printed. DB credentials were read programmatically to build the audit-DB URL, and keys in git history were checked with masking.
- **No source changes.** Builds wrote only to the scratchpad (`vite build --outDir <scratch>`, `tsc --noEmit`). Audit tooling (`pip-audit`, `ruff`) was installed into a throwaway venv outside the repo. `git status` shows no changes from this audit except `reports/`. An untracked `OrbitTalent-logo/` folder appeared during the session; this audit didn't create it.
- **Leftover to clean up:** the `orbittalent_audit_test` database still exists on the local PostgreSQL server (empty schema after the last probe). Drop it with `DROP DATABASE orbittalent_audit_test;` when you no longer need it.

## 2. Existing backend test suite (pytest)

| Run | Command | Result |
|---|---|---|
| A: as configured | `pytest -q` with `TEST_DATABASE_URL` → audit DB (wrapper script) | **34 failed, 38 passed, 1 skipped** (16.1 s) |
| B: isolated from `.env` | same, plus `COOKIE_SECURE=false` in the environment | **72 passed, 1 skipped, 0 failed** (18.4 s) |

- **Run A failure cause (BUG-14):** the developer `backend/.env` sets `COOKIE_SECURE=true`, which `conftest.py` doesn't override. The session cookie is then `Secure` and never sent by the `http://testserver` client, so every authenticated call returns 401. Affected tests: all 8 authenticated `test_api.py` tests, all 22 in `test_ats.py`, and 4 of 8 in `test_auth.py`.
- **The default test DB couldn't be used.** `postgresql+psycopg://postgres:postgres@localhost:5432/orbittalent_test` was rejected (wrong credentials on this server), and `orbittalent_test` doesn't exist.
- **Skipped:** `tests/test_llm_smoke.py::test_extract_and_deep_score_live`. It needs a real API key, and live calls were deliberately avoided (cost, and no consent to send data to the provider).
- **Slowest tests:** all under 0.8 s. The suite is fast.

Breakdown of run B (all passed):

| File | Tests | Covers |
|---|---|---|
| test_api.py | 10 | health, jobs CRUD, criteria extract (fake LLM) and update, upload → score end-to-end, filtered candidate, stage update, analytics |
| test_ats.py | 22 | 13 stages, job delete cascade and tenant scope, history, reject, patch, bulk, search, compare, automation apply/CRUD/auto-reject, upload size (413) and quota (429), analytics expansion, CSV, overview |
| test_auth.py | 8 | register/me, duplicate, short password, wrong password, unknown email, protected endpoint, logout, tenant isolation |
| test_cascade.py | 6 | Tier 0 filter, Tier 2 accept, strong → deep, low confidence → deep, Tier-1 gate filter and pass |
| test_llm.py | 3 (+1 skipped smoke) | criteria summary, fake protocol |
| test_ratelimit.py | 5 | limit, per-IP, buckets, XFF, disabled |
| test_scorers.py | 13 | TXT/DOCX parse, unsupported/garbage, ATS scoring, keyword matching |
| test_similarity.py | 5 | tokenize, BM25 ranking, skill overlap, rank, job similarity |

## 3. Static checks and builds

| Check | Command | Result |
|---|---|---|
| Frontend type-check | `npx tsc -p tsconfig.json --noEmit` | **Pass** (0 errors) |
| Frontend production build | `npx vite build --outDir <scratchpad>/fe-dist` | **Pass** in 4.3 s. Warning: 891.42 kB JS chunk (> 500 kB), see PERF-11 |
| Frontend dependency audit | `npm audit` | **11 vulnerabilities** (1 critical, 5 high, 5 moderate), see SEC-09 |
| Backend dependency audit | `pip-audit -r requirements.txt` (throwaway venv) | **34 advisories in 6 packages**, see SEC-09 |
| Backend lint | `ruff check app tests` (defaults) | 71 findings, mostly B008/F811 idioms. Notable: B904 `search.py:105`, B017 ×3 in `test_ratelimit.py` (ARCH-12) |
| Migrations | `alembic upgrade head` on an empty DB, then `alembic check` | **Pass**: 3 revisions applied, "No new upgrade operations detected" |
| Secrets in git history | `git log --all -S "LLM_API_KEY="` + masked diff inspection | **Pass**: only `sk-...` placeholders in README. `.env` was never committed |

Note: the first `vite build` attempt was killed (exit 137) when the session was interrupted. The retry succeeded.

## 4. Audit probes (custom, executed)
I wrote a scratch script (outside the repo, not committed) that drives the real FastAPI app through `TestClient` against the audit DB.
Every result below comes from that run. Probe names map to findings.

| Probe | Result | Finding |
|---|---|---|
| Keyword false positives ("C#", "R&D", "node", "go") | matched `C, R, Node.js, Go` | BUG-13 |
| ATS `competenc\b` pattern | can't match "competencies" | BUG-17 |
| ATS phone regex on dates | `2019-2021`, `2015 2016`, `8 2019.2020` match. Spaced range `2016 - 2019` doesn't | BUG-17 (partial) |
| Tier-1 similarity, chef CV vs backend JD | **60.2 / 100** (threshold 35) | BUG-04 |
| Score histogram with [2.5, 4.6, 6.3, 8.5, 9.0] | total = 1 | BUG-10 |
| Funnel, 2 candidates new → shortlisted | conversions 0.0 / None / None | BUG-11 |
| CandidateOut telemetry fields | `tier_reached`, `est_cost_usd`, `cache_hit` absent. `/health` lacks `today_cost_usd` | BUG-06 |
| No-LLM upload final status | `pending` (UI polls every 2 s) | BUG-07 |
| Upload to draft job | 202 | BUG-15 |
| Timestamp vs UTC (PG tz Africa/Cairo) | +2.00 h, no offset | BUG-12 |
| Quota at limit → delete job → upload 3 | 429 → **202** | SEC-02 |
| CSV export with `=HYPERLINK(...)` filename | cell starts with `=` | SEC-04 |
| 300-char title / empty title | 500 / 201 | BUG-16 |
| Criteria `min_years=-5`, min > max | 200 | BUG-16 |
| Candidate negative experience and salary | 200 | BUG-16 |
| `rejection_reason` on stage `new` | accepted | BUG-16 |
| Stage new → hired → new | both 200 | ARCH-08 |
| Rule `missing_count_gte: "abc"` then apply | create 201, apply **500** | BUG-09 |
| Assign rule with another tenant's user id | assigned (id = 2) | SEC-07 |
| Rule update with another tenant's `job_id` | 200 | SEC-07 |
| Assign rule with nonexistent user, then apply / upload | apply 500. Candidate `failed`, score lost, SQL error exposed | BUG-09, SEC-12 |
| UI "shortlist" action applied | reported `applied: 1`, stage unchanged | BUG-08 |
| Extract-criteria when LLM fails | 200 and `required_skills=[]` | BUG-02 |
| Deep score when LLM fails + rule "< 5 → reject" | `scored`, 1.0, **rejected** | BUG-01 |
| Concurrent other-tenant usage during scoring | job cost $1.50 instead of $0 | BUG-03 |
| Replay cookie after logout | `/auth/me` 200 | SEC-05 |
| 30 failed logins with rotating XFF | never 429 (control: 429 after 10) | SEC-01 |
| Login timing known vs unknown email | 241 ms vs 7 ms (median of 15) | SEC-10 |
| Register existing email | 409 "Email already registered" | SEC-10 |
| Security headers / `/docs` | none present / 200 | SEC-11 |
| CORS preflight from allowed origin | allowed with credentials (as designed) | (sound) |
| `GET /jobs` with 30 jobs | 32 SQL statements | PERF-07 |
| Timings with 2,000 candidates | search 2,032 ms · list 464 ms / 963 KiB · analytics 324 ms · overview 240 ms · delete 2,686 ms | PERF-03..06 |

## 5. Not tested, and why

| Area | Why not | Residual risk |
|---|---|---|
| Live LLM behavior (accuracy, JSON compliance, prompt-injection susceptibility, real token and cost numbers) | No consent to spend on or send data to the provider. The smoke test is skipped | SEC-03, BUG-23 unmeasured |
| Frontend unit, component, and E2E tests | None exist, and no runner is configured | UI regressions undetected |
| Manual UI walkthrough in a browser | Not performed. Frontend findings come from code reading plus API probes | Visual and UX defects not assessed. Accessibility not audited |
| PDF parsing (incl. malicious PDFs, page bombs) and DOCX zip bombs | No fixtures. Building attack files was out of scope | SEC-06 |
| Load and concurrency tests (parallel uploads, quota race, threadpool saturation) | Single-machine audit, no load tool configured | PERF-01/02, SEC-02 race |
| Clean install from `requirements.txt` | Avoided re-provisioning the environment. The conclusion comes from inspection plus the installed-package list | BUG-05 |
| Deployed environment (Vercel + backend host, TLS, proxy headers, Postgres config) | Out of scope. The production domain wasn't contacted | SEC-01 severity depends on the real proxy chain |
| `alembic downgrade` paths | Not exercised | Rollback safety unknown |
| Multi-worker behavior | Single-process TestClient only | PERF-09 |

## 6. Recommended tests to add (prioritized)

**Backend (pytest):**
1. LLM failure semantics: `_structured → None` must mark the candidate `failed`, skip automation, and leave criteria untouched (BUG-01/02).
2. Cost attribution with interleaved usage from two tenants (BUG-03).
3. Tier-1 gate with realistic off-domain CVs and a long JD (BUG-04).
4. Histogram buckets with fractional scores, and a cumulative funnel with skipped stages (BUG-10/11).
5. Automation schema validation: bad op/value/field/stage/recruiter → 422. Every action type actually changes state (BUG-08/09, SEC-07).
6. CSV export neutralizes `= + - @` (SEC-04).
7. Rate limiter ignores spoofed XFF when no trusted proxy is configured. Replace the current `test_x_forwarded_for_is_used`, which asserts the vulnerable behavior (SEC-01).
8. Logout or token-version bump invalidates old tokens (SEC-05).
9. PDF parsing fixtures: normal, multi-column, scanned (no text), encrypted, many-page (SEC-06).
10. Quota is not reset by deletion, and parallel uploads can't exceed it (SEC-02).
11. Timestamps serialize with an explicit UTC offset (BUG-12).
12. `conftest.py` isolation: tests pass with an arbitrary developer `.env` (BUG-14).

**Frontend (Vitest + React Testing Library; Playwright for E2E):**
1. `api/client.ts` error normalization (422 arrays, HTML error bodies).
2. Polling stops when no candidate is `pending`/`processing`, and after a maximum duration.
3. 401 during a session redirects to `/signin`.
4. E2E: register → create job → extract or enter criteria → upload a TXT CV → see it scored (fake LLM backend) → bulk reject → export CSV.

## 7. Commands used (reproducible)
```bash
# Backend tests (wrapper sets TEST_DATABASE_URL from .env creds -> orbittalent_audit_test, blanks LLM keys)
cd backend
python <scratch>/runtests.py -q -rs -p no:cacheprovider                          # run A
COOKIE_SECURE=false python <scratch>/runtests.py -v -rs -p no:cacheprovider --durations=8   # run B

# Probes
python <scratch>/probes.py

# Migrations (on the audit DB)
alembic history; alembic upgrade head; alembic current; alembic check

# Lint / dependency audit (throwaway venv)
ruff check app tests --no-cache --statistics
pip-audit -r requirements.txt -f json

# Frontend
cd frontend
npx tsc -p tsconfig.json --noEmit
npx vite build --outDir <scratch>/fe-dist --emptyOutDir
npm audit
```
