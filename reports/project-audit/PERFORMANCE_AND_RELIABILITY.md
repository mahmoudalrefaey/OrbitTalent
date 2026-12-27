# Performance and Reliability

Audit date: 2026-12-26 · Commit `b68e3b0`

**How measurements were taken.** I used an in-process FastAPI `TestClient` against local PostgreSQL 17.6 (isolated `orbittalent_audit_test` DB) on the
developer's Windows 11 machine. The dataset was one tenant with **2,000 candidates**, each with ~3 KB of `parsed_text`, plus 30 jobs.
These are single-request wall-clock timings, **not** load tests. Use them to see how cost scales, not as production latencies.

| Endpoint (2,000 candidates) | Measured | Scaling behavior |
|---|---|---|
| `POST /candidates/search` (free text + 2 skill filters) | **2,032 ms** | O(N · text) in Python, per request |
| `GET /jobs/{id}/candidates` | 464 ms, **963 KiB** body | O(N), no pagination, polled every 2 s by the UI |
| `GET /jobs/{id}/analytics` | 324 ms | O(N) ORM rows (incl. `parsed_text`) |
| `GET /analytics/overview` | 240 ms | O(all tenant candidates) |
| `DELETE /jobs/{id}` | **2,686 ms** | ORM cascade loads every child row |
| `GET /jobs` (30 jobs) | **32 SQL statements** | N+1 |

## Summary

| ID | Finding | Severity | Evidence |
|---|---|---|---|
| PERF-01 | Scoring runs as in-process BackgroundTasks: sequential, lost on restart, no retries, unbounded LLM timeouts | High | Inspection |
| PERF-02 | The async upload endpoint makes blocking DB calls on the event loop | Medium | Inspection |
| PERF-03 | Candidate list is unpaginated and polled every 2 s | Medium | Measured |
| PERF-04 | Search loads the tenant's whole candidate table and ranks it in Python | Medium | Measured |
| PERF-05 | Analytics and overview aggregate in Python over full ORM rows | Medium | Measured |
| PERF-06 | Job deletion via ORM cascade is O(children) round-trips | Medium | Measured |
| PERF-07 | N+1 queries in `GET /jobs` | Low | Measured |
| PERF-08 | Usage recording commits the shared pipeline session mid-run, breaking atomicity | Medium | Inspection |
| PERF-09 | Rate limiter: per-process state and unbounded memory | Low | Inspection |
| PERF-10 | Missing indexes for hot filters | Low | Inspection |
| PERF-11 | Frontend ships one 891 kB JS chunk | Low | Measured (build) |
| PERF-12 | Little observability: no structured logging, request metrics, or DB-aware health check | Low | Inspection |
| PERF-13 | Upload path: two commits per file, and whole files buffered before the size check | Low | Inspection |

Related functional reliability defects are in [BUGS_AND_ISSUES.md](BUGS_AND_ISSUES.md):
- BUG-01: LLM failure is turned into a score.
- BUG-07: candidates stuck in `pending`.
- BUG-09: one bad rule discards a paid score.

Parser resource exhaustion is in SEC-06.

---

## PERF-01: In-process BackgroundTasks for scoring (High)
- **Files:** [backend/app/routers/candidates.py:58-67](../../backend/app/routers/candidates.py#L58-L67), [backend/app/routers/candidates.py:139](../../backend/app/routers/candidates.py#L139), [backend/app/services/llm.py:113](../../backend/app/services/llm.py#L113), [backend/app/services/llm.py:149-165](../../backend/app/services/llm.py#L149-L165)
- **Problems:**
  1. **Sequential per request.** Starlette runs a response's background tasks one after another. A 20-CV batch means 20 × (parse + up to 2 LLM calls) processed serially in one worker thread. Each sync task occupies an AnyIO threadpool slot for its whole duration, and the threadpool is shared with every sync endpoint.
  2. **Not durable.** Queued work and file bytes live only in process memory. A deploy, crash, or OOM loses them, and rows stay `pending`/`processing` forever (BUG-07).
  3. **No timeouts.** `OpenAI(base_url=…, api_key=…)` uses SDK defaults, which allow a long per-request timeout plus built-in retries (check the SDK docs for exact values). The code then loops over every fallback model with two JSON attempts each, so the worst-case time for one candidate is the product of all of these.
  4. **No app-level retry or backoff** for transient provider errors. A failure falls through to the "safe default" (BUG-01).
- **Recommendation:** This is the change the README roadmap already names: move scoring to a durable queue (for example RQ, Dramatiq, or Celery with Redis, or a Postgres `SKIP LOCKED` job table to avoid a new dependency). Requirements:
  - Persist the uploaded bytes to object storage or a DB blob first.
  - Set explicit `timeout=` (for example 30–60 s) and `max_retries` on the OpenAI client.
  - Add bounded retries with jitter.
  - Cap concurrency per tenant.
  - Make jobs idempotent, keyed by candidate id.

## PERF-02: Blocking DB calls inside `async def upload_candidates` (Medium)
- **Files:** [backend/app/routers/candidates.py:75-142](../../backend/app/routers/candidates.py#L75-L142)
- **Description:** The endpoint is `async def` (needed for `await upload.read()`), but it then calls the synchronous SQLAlchemy session several times: the quota count, plus a commit, refresh, and `record_initial_stage` commit **per file**. Those calls run on the event-loop thread, so while a 20-file upload is being written, **every other request on that worker is stalled**. The rest of the API uses sync handlers, which FastAPI correctly offloads to the threadpool.
- **Recommendation:** Read the files in the async part, then hand the DB work to `run_in_threadpool` (or make the handler `def` and use `upload.file.read()`). Batch the inserts in one transaction (see PERF-13).

## PERF-03: Unpaginated candidate list, polled every 2 s (Medium)
- **Files:** [backend/app/routers/candidates.py:145-165](../../backend/app/routers/candidates.py#L145-L165), [frontend/src/pages/CandidatesDashboard.tsx:37-48](../../frontend/src/pages/CandidatesDashboard.tsx#L37-L48)
- **Measured:** 464 ms and 963 KiB for 2,000 candidates. While any candidate is `pending` or `processing`, the dashboard re-downloads the whole list every 2 s. With BUG-07 (no-LLM candidates stay `pending`), that continues for as long as the tab is open: about 1.7 GB/hour per open tab at this size. `Interviews`, `Rejected`, and `SkillGaps` also fetch the full list and filter client-side.
- **Recommendation:** Add `limit/offset` (or cursor) pagination and a server-side `stage` filter in the UI. Add a lightweight `GET /jobs/{id}/candidates/status` endpoint returning counts by `score_status` for polling. Stop polling after N minutes or when nothing is changing.

## PERF-04: Search loads every tenant candidate into Python (Medium)
- **Files:** [backend/app/routers/search.py:58-89](../../backend/app/routers/search.py#L58-L89), [backend/app/services/similarity.py:99-126](../../backend/app/services/similarity.py#L99-L126)
- **Measured:** 2.0 s for 2,000 candidates.
- **Description:** All rows matching the SQL filters (including full `parsed_text`) are loaded. Skill filtering then runs the regex matcher on each CV, BM25 tokenizes every CV again on every request, and pagination is applied **after** all of that. Cost grows linearly with tenant size and is repeated on every keystroke-triggered search.
- **Recommendation:** Use PostgreSQL full-text search (`tsvector` generated column + GIN index, `ts_rank_cd`) or `pg_trgm`. Both are built in and need no new service. Precompute normalized skill sets at scoring time (a `skills` JSONB column with a GIN index) for the skill filter. Push `LIMIT/OFFSET` into SQL. Use `load_only()` / `defer(parsed_text)` wherever the text isn't needed.

## PERF-05: Analytics aggregate in Python over full ORM rows (Medium)
- **Files:** [backend/app/routers/analytics.py:38-85](../../backend/app/routers/analytics.py#L38-L85), [backend/app/routers/analytics.py:106-145](../../backend/app/routers/analytics.py#L106-L145)
- **Measured:** 324 ms per job and 240 ms for the overview at 2,000 rows. Every row is materialized with `parsed_text` (the largest column) even though no aggregate reads it. The `IN (...)` list of every candidate id for stage events grows with the job.
- **Recommendation:** Use SQL `GROUP BY` for counts, averages, and histograms (`width_bucket`). Join `stage_events` on `candidates.job_id` instead of a giant `IN`. At minimum, `defer(Candidate.parsed_text)`. Cache overview results briefly if they get heavy.

## PERF-06: Job deletion via ORM cascade (Medium)
- **Files:** [backend/app/routers/jobs.py:179-193](../../backend/app/routers/jobs.py#L179-L193), [backend/app/models.py:134-139](../../backend/app/models.py#L134-L139), [backend/app/models.py:228-232](../../backend/app/models.py#L228-L232)
- **Measured:** 2.7 s for a job with 2,000 candidates. The request also holds a long transaction. SQLAlchemy's `cascade="all, delete-orphan"` loads every candidate and every stage event and issues a DELETE per row.
- **Recommendation:** Add `ondelete="CASCADE"` to the FKs (`stage_events.candidate_id`, `candidates.job_id`, `scoring_criteria.job_id`, `automation_rules.job_id`) with `passive_deletes=True` on the relationships, via an Alembic migration. A single `DELETE FROM jobs` then cascades in the database.

## PERF-07: N+1 in `GET /jobs` (Low)
- **Files:** [backend/app/routers/jobs.py:42-56](../../backend/app/routers/jobs.py#L42-L56), [backend/app/routers/jobs.py:75-82](../../backend/app/routers/jobs.py#L75-L82)
- **Measured:** 30 jobs produced 32 statements: one `COUNT` per job.
- **Recommendation:** Use one query: `select(Job, func.count(Candidate.id)).outerjoin(Candidate).group_by(Job.id)`.

## PERF-08: `record_usage` commits the shared session mid-pipeline (Medium, reliability)
- **Files:** [backend/app/services/usage.py:79-105](../../backend/app/services/usage.py#L79-L105), [backend/app/services/pipeline.py:61-62](../../backend/app/services/pipeline.py#L61-L62), [backend/app/services/pipeline.py:167-173](../../backend/app/services/pipeline.py#L167-L173)
- **Description:** The pipeline passes its own session into the LLM layer, and `record_usage` calls `db.commit()`. That commit also flushes the candidate's half-written state (parsed text, ATS score, keywords) at an arbitrary point. The `except` block's `db.rollback()` therefore can't restore a consistent row, so the database can end up with a mixture of new and old fields. Separately, any exception after scoring (for example in automation, BUG-09) rolls back the paid LLM results entirely.
- **Recommendation:** Record usage on a **separate** short-lived session (or via `begin_nested()`), and keep the candidate update in one transaction. Commit scoring results, then run automation in its own transaction so a rule failure can't erase a score.

## PERF-09: Rate limiter: per-process state and unbounded memory (Low)
- **Files:** [backend/app/services/ratelimit.py:30-63](../../backend/app/services/ratelimit.py#L30-L63)
- **Description:**
  1. State lives in a module-level dict, so `uvicorn --workers N` (or several instances) multiplies the allowance by N.
  2. Keys are never evicted. The "opportunistic cleanup" at lines 60-62 is dead code, because `dq` is never empty right after `append`. Combined with spoofable XFF (SEC-01), an attacker can grow the dict without bound, one entry per fake IP.
- **Recommendation:** Prune keys whose newest timestamp is older than the window (periodically or on access). Use Redis, or a Postgres table, when scaling out.

## PERF-10: Missing indexes for hot filters (Low)
- **Files:** [backend/app/models.py](../../backend/app/models.py)
- **Observations:**
  - The quota query filters `candidates(tenant_id, created_at)`, but only `tenant_id` is indexed.
  - `usage_records` is filtered by `created_at` alone (BUG-03 should change this to `candidate_id`).
  - `candidates.stage` and `candidates.score_status` are filtered and sorted with no index.
  - Not measured at scale. Existing single-column indexes keep this acceptable for small tenants.
- **Recommendation:** Add composite indexes `(tenant_id, created_at)`, `(job_id, stage)`, and `(job_id, score_status)` once query patterns are fixed. Verify with `EXPLAIN ANALYZE` on realistic data.

## PERF-11: Single 891 kB frontend bundle (Low)
- **Evidence:** `vite build` produced `index-*.js` at 891.42 kB (256.81 kB gzip), and Vite warned about the 500 kB chunk limit. Every route, including the public landing page, downloads Recharts, Framer Motion, and the whole app.
- **Recommendation:** Lazy-load route components (`React.lazy` + `Suspense`), especially Analytics and SkillGaps (Recharts), and split the marketing pages from the app.

## PERF-12: Observability (Low)
- **Files:** [backend/app/main.py:48-55](../../backend/app/main.py#L48-L55), [backend/app/config.py:109-119](../../backend/app/config.py#L109-L119)
- **Description:**
  - No logging configuration, so `logging.getLogger("orbittalent.*")` output depends on uvicorn defaults. There's no request ID and no structured log lines.
  - The LLM layer logs model failures, but not per-candidate outcomes, latency, or token totals.
  - `/health` doesn't touch the database, so it reports `ok` while the DB is down.
  - There are no metrics for queue depth, scoring latency, tier distribution over time, or provider error rates.
- **Recommendation:** Configure `logging.config.dictConfig` with JSON output and a request-ID middleware. Log one summary line per scored candidate (tier, latency, tokens, cost). Split health into `/health/live` and `/health/ready` (the latter does `SELECT 1`). Metrics can come later.

## PERF-13: Upload path inefficiencies (Low)
- **Files:** [backend/app/routers/candidates.py:116-140](../../backend/app/routers/candidates.py#L116-L140)
- **Description:** Every file is fully read before its size is checked (see also SEC-06). Rows are created with two commits each (`commit` + `refresh`, then `record_initial_stage` commits again), so a 20-file batch makes ~60 round-trips. A failure midway leaves a partial batch, contradicting the "rejected atomically" claim in the README.
- **Recommendation:** Validate sizes while streaming, `add_all` the candidates and their initial events, then `flush` and commit **once**. Enqueue the background work after the commit succeeds.
