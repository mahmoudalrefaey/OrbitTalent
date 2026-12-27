# Audit findings: status in the v2 rebuild

The December 2026 audit (this folder) was run against the V1 backend, which `backend-v2` replaced
rather than patched. This file records what became of each of the 65 findings in v2.

**Status values**
- **Tested**: fixed, and a test fails if it comes back.
- **Fixed**: fixed in code or design; not covered by a dedicated test.
- **N/A by design**: the v2 design has nothing for the finding to apply to.
- **Mitigated**: the risk is reduced, and the note says what remains.
- **Open**: not done yet, with the reason.

Test names below are in `backend/tests/`. Checked on 2026-12-27 at the Phase 10 commit.

## Bugs

| ID | Finding | Status | Evidence in v2 |
| --- | --- | --- | --- |
| BUG-01 | LLM outage recorded as a 1/10 score, can auto-reject | Tested | `test_ai_failure_is_never_a_score_and_resumes_from_cache`, `test_ai_down_for_good_marks_failed_not_rejected`, `test_ai_unavailable_is_retried_never_scored` |
| BUG-02 | Failed extraction wipes saved criteria | Tested | Extraction only proposes; `test_extract_proposes_without_saving`, `test_extract_failure_keeps_saved_criteria_and_refunds_quota` |
| BUG-03 | Per-candidate cost counts every tenant's usage | Fixed | Cost is summed from the candidate's own `score_runs`. Every `usage_records` row carries its workspace or user. |
| BUG-04 | T1 similarity gate passes irrelevant CVs | Tested | Hybrid embeddings + full-text with a floor calibrated on live Gemini; `test_golden_chef_cv_fails_the_gate_without_ai`, `test_golden_partial_cv_stops_at_t1` |
| BUG-05 | `requirements.txt` missing the DB driver | N/A by design | `uv.lock`; CI runs `uv sync --frozen` and the Docker build uses the lock |
| BUG-06 | UI shows "Tier 0" and no cost | Fixed | `CandidateOut` returns `tier_reached`, `cache_hit` and `est_cost_usd`; the candidate page shows the tier and cost |
| BUG-07 | Candidates stuck pending forever; UI polls forever | Tested | The queue has leases, retries and a max-attempts limit: `test_stuck_job_is_reclaimed_after_lease`, `test_transient_errors_back_off_then_give_up`. The frontend polls with backoff and stops after 10 minutes (`src/lib/poll.ts`). |
| BUG-08 | "Shortlist" action does nothing | Tested | It's a real stage move; `test_rules_run_after_scoring` |
| BUG-09 | Malformed rules crash the endpoint and fail candidates | Tested | `test_rules_are_validated`, `test_a_broken_rule_never_fails_scoring` |
| BUG-10 | Score histogram drops most scores | Tested | Fixed 0–100 buckets; `test_score_buckets` |
| BUG-11 | Funnel and conversion analytics wrong | Tested | Counts the furthest stage reached, including people later rejected; `test_job_analytics_and_funnel` |
| BUG-12 | Timestamps in server-local time with no offset | Tested | Every column is `timestamptz`; offsets asserted in `test_create_list_read` and `test_stage_moves_and_history` |
| BUG-13 | Keyword false positives for short or common-word skills | Tested | Word boundaries, aliases, and case kept for short terms; `test_keyword_mentions` |
| BUG-14 | Tests fail on a normal developer machine | Tested | Tests pin their own environment and database (`conftest.py`); CI runs them on a clean runner |
| BUG-15 | Uploads to draft jobs skip the free tiers | Tested | `test_upload_needs_a_ready_job` |
| BUG-16 | Validation gaps: 500s and inconsistent data | Tested | Length, range and min ≤ max validators; a rejection reason is kept only for rejected candidates; `test_create_validation`, `test_save_criteria_validation`, `test_assessment_validation` |
| BUG-17 | ATS regex heuristics broken | N/A by design | There is no regex ATS scorer. Readability is part of the T2 AI review. |
| BUG-18 | `missing_count_gte` counts every missing keyword | Tested | Fixed in Phase 10: counts only the role's required skills that the CV doesn't show; `test_missing_count_only_counts_required_skills` |
| BUG-19 | Extract persists before confirm and resets weights | Tested | Proposal only (`test_extract_proposes_without_saving`). Phase 10: Role details keeps the user's weights when it applies a new proposal. |
| BUG-20 | No global 401 handling | Fixed | `setUnauthorizedHandler` signs out locally, and `RequireAuth` sends the user to `/signin` |
| BUG-21 | 422 arrays shown as `[object Object]`, plus an "Error:" prefix | Fixed | `errorFrom` reads the first validation message; every page uses `errorText` (Phase 10). A 5xx without JSON shows a plain message. |
| BUG-22 | Wrong prices for fallback models | N/A by design | The free tier costs $0. Prices are optional per-model config (`MODEL_PRICES_USD_PER_MTOK`) with no defaults. |
| BUG-23 | Valid T2 answers with more than 5 gaps rejected | Fixed | No list caps in the response schema; lists are trimmed after validation |
| BUG-24 | Automation runs inconsistently across paths | Tested | Both paths act on `scored` and `filtered_out` candidates. The job's rule list includes workspace-wide rules. `test_apply_rules_to_existing_candidates` |

## Security

| ID | Finding | Status | Evidence in v2 |
| --- | --- | --- | --- |
| SEC-01 | Rate limit bypassed by spoofing `X-Forwarded-For` | N/A by design | Sign-in is Supabase Auth. API limits are keyed by user and workspace in Postgres, never by IP; `test_extract_is_rate_limited_per_minute` |
| SEC-02 | LLM spend and upload quota bypass | Tested | The allowance is reserved in Postgres before each AI call (workspace, user, global, per month). `test_workspace_daily_allowance`, `test_upload_quota_counts_uploads_not_live_candidates`, `test_monthly_assessment_quota` |
| SEC-03 | Prompt injection via CV text | Mitigated | CV and job text are fenced as untrusted data (`test_prompts_fence_untrusted_text`). Rules act only on scores, never on free text. Tailoring has a guardrail against invented facts (`test_guardrail`). A crafted CV can still sway a score. |
| SEC-04 | CSV formula injection | Tested | `test_csv_cells_defuse_formulas`, `test_csv_export` |
| SEC-05 | Sessions can't be revoked | Mitigated | Supabase sessions use short access tokens (1 h by default). Sign-out revokes the refresh token on the server. A stolen access token still works until it expires. |
| SEC-06 | Unbounded inputs and parser exhaustion | Tested | Body-size middleware, bounded file reads, page cap, zip-bomb check, field limits; `test_upload_limits`, `test_zip_bomb_is_refused_before_opening`, `test_pdf_text_and_page_cap` |
| SEC-07 | Automation rules accept cross-tenant references | Tested | `test_rule_crud_and_job_scoping` |
| SEC-08 | Insecure JWT secret default | N/A by design | Asymmetric Supabase tokens verified through JWKS; HS256 is refused (`test_hs256_token_is_rejected`) |
| SEC-09 | Vulnerable dependencies | Fixed | Phase 10: upgraded react-router 6 to 7.18.8, and `npm audit` now reports 0. CI runs `npm audit` and `pip-audit` on every change. |
| SEC-10 | Account enumeration | Mitigated | Sign-in errors are generic (Supabase). Sign-up deliberately says when an email is already registered, the UX trade-off the audit allowed. Supabase's timing is outside our code. |
| SEC-11 | Missing security headers; public API docs | Tested | Phase 10: API header middleware, HSTS in production, docs off in production (`test_security_headers`, `test_production_hides_docs_and_sends_hsts`). The SPA gets a generated `_headers` CSP, checked live in Chrome. |
| SEC-12 | Internal error details returned to clients | Fixed | Exception text stays in `jobs_queue` and the logs. Users get curated messages (`GENERIC_FAILURE` or the handler's own wording). |
| SEC-13 | Hard-coded `DEFAULT_TENANT_ID = 1` | N/A by design | The workspace always comes from the verified token (`require_hr`) |
| SEC-14 | CSRF and cookie hygiene | N/A by design | Bearer tokens, no cookies; CORS `allow_credentials=False` with an origin allowlist (`test_cors_allows_configured_origin_only`) |

## Performance and reliability

| ID | Finding | Status | Evidence in v2 |
| --- | --- | --- | --- |
| PERF-01 | In-process BackgroundTasks for scoring | Tested | Postgres `jobs_queue` (SKIP LOCKED, leases, backoff), woken by pg_net and swept by pg_cron |
| PERF-02 | Blocking DB calls in `async def` | Fixed | No route is `async def`; FastAPI runs sync routes in its threadpool |
| PERF-03 | Unpaginated candidate list polled every 2 s | Fixed | `limit`/`offset` plus `X-Total-Count`; polling backs off and stops |
| PERF-04 | Search loads every candidate into Python | Fixed | Hybrid search runs in SQL (pgvector + full-text, RRF) with filters in SQL |
| PERF-05 | Analytics aggregate in Python over full rows | Mitigated | Still Python over one job's rows, bounded by the 500 CVs/month workspace quota. Move to SQL aggregates if a role passes about 10k candidates. |
| PERF-06 | Job deletion via ORM cascade | Fixed | One DELETE; Postgres `ON DELETE CASCADE` does the rest (no ORM relationships) |
| PERF-07 | N+1 in `GET /jobs` | Fixed | One grouped count query (`_candidate_counts`) |
| PERF-08 | `record_usage` commits mid-pipeline | Fixed | Usage rows join the caller's transaction; only explicit checkpoints commit |
| PERF-09 | Per-process, unbounded rate limiter | Fixed | Postgres counters shared by every instance |
| PERF-10 | Missing indexes for hot filters | Fixed | Indexes on every workspace, user, job and document key and on `ai_cache.owner`; GIN on the full-text column; vector index on chunks |
| PERF-11 | Single 891 kB bundle | Fixed | Phase 8/10: lazy routes and vendor chunks; largest chunk 233 kB |
| PERF-12 | Observability | Mitigated | Phase 10: app log setup (JSON lines in production), one summary line per scored CV, and the `/api/health/ready` DB probe (`test_ready_checks_the_database`). No request IDs or metrics yet. |
| PERF-13 | Upload path inefficiencies | Tested | Each file read stops at the size limit plus one byte, and the request is one transaction. Storage failures refund and save nothing (`test_storage_outage_refunds_and_saves_nothing`). |

## Architecture and code quality

| ID | Finding | Status | Evidence in v2 |
| --- | --- | --- | --- |
| ARCH-01 | Duplicated ownership helpers | Fixed | One scoped getter per resource (`get_job`, `get_candidate`, and the coach equivalents); isolation suites in `test_isolation.py` and `test_coach.py` |
| ARCH-02 | Import-time settings capture | Fixed | `get_settings()` is read at call time; tests override it per test |
| ARCH-03 | `create_all()` on startup | Fixed | Alembic owns the schema; `alembic check` is clean |
| ARCH-04 | Stringly-typed JSON contracts | Fixed | Stored JSON (criteria, rules, edits) and every AI answer go through Pydantic models |
| ARCH-05 | Business logic in routers | Mitigated | Scoring, coach, automation, analytics and search live in `app/services/`. `routers/me_coach.py` still holds the preview/export glue and could be split. |
| ARCH-06 | Fabricated scores for filtered candidates | Fixed | Filtered candidates keep `overall_score = None` and are labelled as filtered |
| ARCH-07 | Hand-maintained API contract | Open | `frontend/src/api/client.ts` is still written by hand. Generating types from `/openapi.json` (for example with openapi-typescript) is the follow-up. |
| ARCH-08 | No stage transition model | Tested | `services/pipeline.py` (terminal stages, history); `test_stage_moves_and_history`, `test_same_stage_is_a_no_op` |
| ARCH-09 | Dead, stale and legacy code | Open | `legacy/backend/` is kept as reference until launch, then deleted (plan). Every frontend page is routed. |
| ARCH-10 | Documentation drift | Fixed | Phase 10: root README rewritten for v2; `backend/README.md` and `frontend/README.md` cover setup |
| ARCH-11 | Testing gaps and fragility | Mitigated | 182 backend tests, including golden sets, isolation and guardrails. The frontend has type checks and a build but no automated UI tests; the e2e runs were done by hand (Phase 8). |
| ARCH-12 | No enforced tooling | Fixed | CI: ruff, format check, pytest, pip-audit, Docker build (backend); tsc, build, npm audit (frontend) |
| ARCH-13 | Failures encoded as values | Fixed | Failures raise (`AIUnavailable`, `Permanent`, `Retry`, `Defer`) and end as `failed` with a reason, never as a score |
| ARCH-14 | Hand-rolled BM25 | Fixed | Postgres full-text search (`tsvector`, GIN) |

## Summary

- 65 findings: 24 tested, 25 fixed, 7 N/A by design, 7 mitigated, 2 open.
- Open: ARCH-07 (generated API types) and ARCH-09 (delete `legacy/` before launch).
- Left for deploy (Phase 9): request IDs and metrics (PERF-12), the dedicated DB role, and the
  worker secret in Vault.
