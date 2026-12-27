# Improvement Roadmap

Audit date: 2026-12-26 · Commit `b68e3b0`

Each item references the finding it resolves. Complexity: **S** is under 1 day, **M** is 1–3 days, **L** is more than 3 days, for one developer familiar with the code.
"Depends on" lists items that should land first. The order inside each phase is the suggested execution order.

---

## Phase 1: Critical fixes (do immediately)

These address incorrect hiring outcomes, wrong money figures, uncontrolled spend, and an uninstallable backend.

| # | Task | Resolves | Cx | Depends on | Benefit |
|---|---|---|---|---|---|
| 1.1 | Fix `requirements.txt`: replace `psycopg2` with pinned `psycopg[binary]`, and pin every dependency | BUG-05 | S | — | A clean install actually runs |
| 1.2 | Make LLM failures explicit: raise a typed error from `quick_score`/`deep_score`/`extract_criteria`. The pipeline marks the candidate `failed` and skips automation. Extract returns 502 without writing | BUG-01, BUG-02, ARCH-13 | M | — | No more auto-rejections caused by provider outages. Criteria are never silently wiped |
| 1.3 | Trust only configured proxy hops for client IP. Firewall the backend to the proxy. Add per-email login throttling | SEC-01 | S | — | Brute-force and credential-stuffing protection actually works |
| 1.4 | Spend controls: count quota from an append-only ledger, enforce it atomically, add per-tenant and global daily **cost** caps checked before each LLM call, rate-limit and cap `extract-criteria` | SEC-02 | M | 1.3 | Caps the operator's exposure on the shared API key |
| 1.5 | Attribute usage to a candidate (`usage_records.candidate_id`) and sum by id | BUG-03 | S | — | Correct per-candidate and per-job cost. Ends the cross-tenant leak |
| 1.6 | Typed, validated automation schemas (conditions and actions). Validate `job_id`/`recruiter_id` ownership on create **and** update. Map or remove "shortlist". Count only effective applications. Evaluate rules defensively after the score is committed | BUG-08, BUG-09, SEC-07, ARCH-04 | M | — | Rules can't crash scoring, discard paid results, or cross tenants |

## Phase 2: High-priority (correctness, security, stability)

| # | Task | Resolves | Cx | Depends on | Benefit |
|---|---|---|---|---|---|
| 2.1 | Rebuild the Tier-1 gate: skill coverage and must-haves first. Lexical similarity against a real corpus with stop-word removal. Add regression fixtures | BUG-04, ARCH-14 | M | — | The core cost-saving claim holds. Fewer paid calls |
| 2.2 | Keyword matcher boundaries for `+#.`, handling for ambiguous short skills, remove the `.net` → C# alias | BUG-13 | S | — | Fewer false "matched" skills. More trustworthy Tier 0 |
| 2.3 | Return `tier_reached`, `est_cost_usd`, `cache_hit` in `CandidateOut`. Remove `today_cost_usd` from the TS types. Generate TS types from OpenAPI | BUG-06, ARCH-07 | S → M | 1.5 | The UI shows real tier and cost. Contract drift is caught at build time |
| 2.4 | Durable scoring queue (Postgres `SKIP LOCKED` table or Redis-backed worker): persisted CV bytes, explicit OpenAI `timeout`/`max_retries`, bounded retries, stale-job reaper, re-score endpoint | PERF-01, BUG-07 | L | 1.2 | Restarts no longer lose work. No stuck candidates. Predictable latency |
| 2.5 | Distinct status for deterministic-only scoring. UI polling cap and a lightweight status endpoint | BUG-07, PERF-03 | S | — (better with 2.4) | Ends infinite polling and wasted bandwidth |
| 2.6 | CSV formula neutralization (server and client) | SEC-04 | S | — | Exports can't trigger formula execution in recruiters' spreadsheets |
| 2.7 | Session revocation (`token_version`), shorter lifetime, constant-time login (dummy bcrypt) | SEC-05, SEC-10 | S | — | Logout actually logs out. No timing enumeration |
| 2.8 | Fail startup on the default `JWT_SECRET` in production mode | SEC-08 | S | — | Prevents forgeable sessions from misconfiguration |
| 2.9 | Dependency upgrades: `npm audit fix` (react-router), then python-multipart, starlette/FastAPI, PyJWT, pdfplumber/pdfminer. Plan the Vite major upgrade | SEC-09 | M | 1.1 | Removes known vulnerabilities on the upload and auth paths |
| 2.10 | Input limits: `max_length` on strings and lists, numeric ranges, `min ≤ max` validators, a request-body cap, streaming size checks, PDF page and char caps (subprocess with timeout) | SEC-06, BUG-16, PERF-13 | M | — | No 500s on bad input. Bounded memory and CPU per request |
| 2.11 | Test isolation: pin every setting in `conftest.py` (or `Settings(_env_file=None)`), document `TEST_DATABASE_URL`, add a CI job with a Postgres service | BUG-14, ARCH-12 | S | — | The suite is green on any machine, and regressions get caught |
| 2.12 | Prompt-injection hardening: delimit untrusted CV text, cross-check scores against deterministic coverage, keep a human in the loop before automated advancement | SEC-03 | M | 1.2 | Applicants can't game ranking or automation |

## Phase 3: Medium-priority (maintainability and performance)

| # | Task | Resolves | Cx | Depends on | Benefit |
|---|---|---|---|---|---|
| 3.1 | Store timestamps as `timestamptz` (Alembic migration) and serialize with an offset, or force a UTC session time zone | BUG-12 | S–M | — | Correct times in every browser |
| 3.2 | Fix analytics math: half-open histogram buckets, cumulative funnel, exclude filtered candidates from score averages, stop fabricating `overall_score=1.0` | BUG-10, BUG-11, ARCH-06 | S | — | Dashboards report true numbers |
| 3.3 | Move scored candidates to `ai_screened`. Add a stage transition table to `change_stage`. Allow `rejection_reason` only with `rejected` | BUG-11, ARCH-08, BUG-16 | M | 3.2 | Consistent lifecycle data |
| 3.4 | Fix `async` upload blocking: do DB work in the threadpool, use one transaction per batch | PERF-02, PERF-13 | S | — | Uploads stop stalling other requests. Batches become atomic |
| 3.5 | Paginate candidate lists. SQL aggregates for analytics. `defer(parsed_text)`. Remove the N+1 in `/jobs` | PERF-03, PERF-05, PERF-07 | M | — | Roughly flat latency as jobs grow |
| 3.6 | Postgres full-text search plus precomputed skills for `/candidates/search`, with pagination in SQL | PERF-04, ARCH-14 | M | 2.2 | Search goes from seconds to milliseconds at scale |
| 3.7 | DB-level `ON DELETE CASCADE` with `passive_deletes` | PERF-06 | S | — | Fast, short-transaction job deletes |
| 3.8 | Separate session for usage recording; commit scoring before automation | PERF-08 | S | 1.5, 1.6 | Atomic candidate updates |
| 3.9 | Consolidate ownership dependencies. Inject settings via `Depends`. Gate `create_all` behind a dev flag | ARCH-01, ARCH-02, ARCH-03 | M | — | Less duplication. Easier testing. Clear schema ownership |
| 3.10 | Extract upload, search, and analytics services out of routers | ARCH-05 | M | 3.5, 3.6 | Reusable for future ingestion paths |
| 3.11 | Fill test gaps (see TEST_RESULTS §6): LLM layer, PDF parsing, analytics, automation, security regressions. Add Vitest + RTL and one Playwright happy path | ARCH-11 | L | 1.x, 2.x as they land | Guards every fix above |
| 3.12 | Extraction returns a proposal and persists only on confirm. Preserve custom weights | BUG-19 | S | 1.2 | Matches what the UI says |
| 3.13 | Frontend: global 401 handler, normalized error messages | BUG-20, BUG-21 | S | — | Sessions expire gracefully. Errors are readable |

## Phase 4: Low-priority enhancements

| # | Task | Resolves | Cx | Benefit |
|---|---|---|---|---|
| 4.1 | Security headers middleware and SPA CSP. Disable `/docs` in production. Origin check for unsafe methods. Sanitize `candidate.error` | SEC-11, SEC-12, SEC-14 | S | Defense in depth |
| 4.2 | Remove `DEFAULT_TENANT_ID` defaults | SEC-13 | S | A missing tenant fails loudly |
| 4.3 | ATS heuristic fixes (`competenc\w*`, stricter phone regex, heading detection) | BUG-17 | S | More accurate ATS scores |
| 4.4 | Per-model price map. Correct default prices | BUG-22 | S | Accurate cost analytics |
| 4.5 | `missing_required` field for automation. Unify rule eligibility. Show tenant-wide rules | BUG-18, BUG-24 | S | Rules behave as labeled |
| 4.6 | Reject uploads to non-`ready` jobs | BUG-15 | S | No accidental paid scoring without criteria |
| 4.7 | Truncate `top_gaps` instead of failing validation | BUG-23 | S | Fewer needless escalations |
| 4.8 | Route-level code splitting | PERF-11 | S | Faster first load, especially the landing page |
| 4.9 | Rate-limiter key eviction | PERF-09 | S | Bounded memory |
| 4.10 | Composite indexes after query fixes, verified with `EXPLAIN ANALYZE` | PERF-10 | S | Index-backed hot queries |
| 4.11 | Structured logging, request IDs, readiness check with DB ping, per-candidate summary log | PERF-12 | S–M | Operability |
| 4.12 | Delete dead and stale code. Restore `.env.example`. Fix README claims. Add ruff, ESLint, and pre-commit | ARCH-09, ARCH-10, ARCH-12 | S | Accurate docs. Enforced style |
| 4.13 | UI for existing backend features: stage history, profile edit, rule edit/toggle, server CSV export | ARCH §1 | M | Use what's already built |

## Phase 5: Future considerations (long-term)

| Topic | Notes |
|---|---|
| Team accounts and RBAC | The 1:1 user-to-tenant model is baked into `users.tenant_id UNIQUE` and `assigned_recruiter_id`. Plan a `memberships(user_id, tenant_id, role)` table before teams ship. Tenant scoping via helpers (3.9) makes the switch tractable |
| Horizontal scaling | Requires 2.4 (queue), shared rate-limit state (Redis/Postgres), and object storage for CVs. Session revocation (2.7) needs a shared store |
| Data protection and compliance | CVs are personal data. Plan retention and deletion policies, a candidate data export and delete path, encryption at rest for `parsed_text`, an audit log of who viewed or changed candidates, and a review of the LLM provider's data-processing terms |
| Fairness and explainability | Automated rejection on AI scores raises bias and regulatory concerns in many jurisdictions. Keep a human review step, log the inputs that drove each automated decision, and periodically compare outcomes across groups |
| Embeddings | If the provider (or a local model) later offers embeddings, a hybrid lexical plus semantic gate would improve Tier 1. Use `pgvector` to stay on Postgres |
| Email / ATS ingestion | Build on the extracted upload service (3.10) and the queue (2.4) |

## Dependency graph (critical path)

```
1.1 ──► 2.9
1.2 ──► 2.4 ──► 2.5
   └──► 2.12, 3.12
1.3 ──► 1.4
1.5 ──► 2.3, 3.8
1.6 ──► 3.8
2.2 ──► 3.6
3.2 ──► 3.3
3.5/3.6 ──► 3.10
everything ──► 3.11 (tests accompany each fix; listed once for planning)
```
