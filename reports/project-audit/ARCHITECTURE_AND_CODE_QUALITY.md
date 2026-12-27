# Architecture and Code Quality

Audit date: 2026-12-26 · Commit `b68e3b0` · ~12.3k lines (backend Python ~3.4k incl. tests, frontend TSX/TS ~6.5k, README ~0.5k)

## 1. What the system is

| Layer | Implementation |
|---|---|
| API | FastAPI 0.115 (sync handlers + one async upload handler). Routers: `auth`, `jobs`, `candidates`, `search`, `analytics`, `automation`. |
| Domain services | `cascade` (tiered scoring), `pipeline` (per-CV orchestration), `similarity` (hand-written BM25), `keyword_matcher`, `ats_scorer`, `cv_parser`, `automation`, `candidate_service` (stage changes), `analytics_service`, `usage`, `llm`, `ratelimit`, `auth`. |
| Persistence | SQLAlchemy 2.0 ORM on PostgreSQL. Alembic has 3 migrations, which **apply cleanly from empty and match the models** (`alembic check`: "No new upgrade operations detected"). |
| Async work | FastAPI `BackgroundTasks` (in-process). |
| LLM | OpenAI SDK against an OpenAI-compatible gateway, with JSON-prompted structured output, Pydantic validation, one retry, and model fallbacks. |
| Frontend | React 18 + TS (strict), Vite 5, TanStack Query, React Router 6, Tailwind, Framer Motion, Recharts. One hand-written API client. |
| Deploy (from repo) | Vercel SPA with an `/api/*` rewrite to a separately hosted backend (`frontend/vercel.json`). |

**Intended vs. implemented.** The README's feature list is mostly implemented on the backend. These gaps were verified:
- Tier 2 never filters, although the README and `pipeline.py:147` say Tier 2 can reject for "low AI score". `cascade.py:106-124` has no reject branch, so that mapping in the pipeline is unreachable.
- The "prompt-cached criteria block" (`cascade.py:11-12`) isn't implemented. There's no cache control, and any provider-side prefix caching is incidental.
- `ai_screened`/`qualified` stages are never assigned by the system (BUG-11).
- These backend capabilities have **no UI**:
  - Stage history (`api.candidateHistory`)
  - Candidate profile editing (`api.patchCandidate`)
  - Rule editing or enable/disable (`api.updateAutomationRule`)
  - Server-side CSV export (`api.exportCsvUrl`)
  - Tenant-wide rules
  - Recruiter assignment

  All four client methods are defined in `client.ts` but never called.
- The `/app/settings` page contains only a dark-mode toggle. There's no account, password, or profile management.
- `Pricing` and SSO buttons are explicit "Coming soon" placeholders, labeled honestly as a demo.

## 2. Strengths worth keeping
- **A clear deterministic/LLM split** behind an `LLMService` `Protocol`, which makes the cascade and pipeline testable without a network. The existing tests use it well.
- **Consistent tenant scoping and 404-on-foreign-access** in every router (one exception, SEC-07).
- **A single choke point for stage changes** (`candidate_service.change_stage`) with append-only history.
- **Migrations kept in sync with the models.** Settings are driven by env, with sensible typed defaults (`pydantic-settings`).
- **Frontend hygiene.** `strict` TypeScript type-checks with zero errors (`tsc --noEmit`). TanStack Query is used consistently. There's no raw HTML injection.
- **The README explains the mechanics and trade-offs** better than most MVPs. Its inaccuracies are listed in ARCH-10.

## 3. Findings

Severity for counting purposes: **Medium:** ARCH-04, ARCH-07, ARCH-11, ARCH-13 (each is the root cause of confirmed bugs or leaves them undetected). **Low:** all others.

| ID | Finding | Impact | Effort |
|---|---|---|---|
| ARCH-01 | Ownership and lookup helpers duplicated in 4 places | Maintainability, inconsistency risk | Small |
| ARCH-02 | `settings = get_settings()` captured at import time in 8 modules | Testability, config drift | Small |
| ARCH-03 | `create_all()` on every startup alongside Alembic | Schema-management ambiguity | Small |
| ARCH-04 | Stringly-typed JSON contracts (rules, bulk actions) with no schema | Root cause of BUG-08/09, SEC-07 | Medium |
| ARCH-05 | Business logic in routers; inline imports | Cohesion, reuse | Medium |
| ARCH-06 | "Filtered" candidates get a fabricated `overall_score = 1.0` | Analytics pollution, semantic confusion | Small |
| ARCH-07 | Frontend/backend contract maintained by hand | Root cause of BUG-06 | Medium |
| ARCH-08 | Stage lifecycle has no transition model | Data quality | Medium |
| ARCH-09 | Dead, stale, and legacy code | Noise, misleading | Small |
| ARCH-10 | Documentation drift | Onboarding errors | Small |
| ARCH-11 | Test suite gaps and fragility | Regressions undetected | Medium–Large |
| ARCH-12 | No lint, format, type-check, or CI configuration | Quality not enforced | Small |
| ARCH-13 | Error-handling strategy: "never raise", with failures encoded as values | Root cause of BUG-01/02 | Medium |
| ARCH-14 | Hand-rolled BM25 vs. database full-text search | Correctness and performance (BUG-04, PERF-04) | Medium |

### ARCH-01: Duplicated ownership helpers
- `_get_owned_job` ([routers/jobs.py:30-39](../../backend/app/routers/jobs.py#L30-L39)) and `_owned_job` ([routers/candidates.py:44-48](../../backend/app/routers/candidates.py#L44-L48)) are identical. `analytics.py:34-36`, `analytics.py:92-94`, `automation.py:46-48`, and `automation.py:74-76` re-implement the same check inline. `update_rule` forgot it, which is how SEC-07 happened.
- **Better:** a `deps.py` dependency such as `OwnedJob = Annotated[Job, Depends(get_owned_job)]`, plus a generic `get_owned(db, Model, id, tenant_id)`. That gives one place to audit.

### ARCH-02: Import-time settings capture
- `settings = get_settings()` runs at module import in `db.py`, `main.py`, `services/auth.py`, `ratelimit.py`, `llm.py`, `usage.py`, `cascade.py`, `similarity.py`, and `routers/auth.py`/`candidates.py`. Tests must set environment variables before *any* import (`conftest.py:14-31`) and must mutate the singleton to change behavior (`test_ratelimit.py`). This is why the `.env` leaks into tests (BUG-14). `similarity.py:26` imports settings but never uses them.
- **Better:** inject `Settings` via `Depends(get_settings)` in routers and pass explicit parameters into services. Tests can then use `app.dependency_overrides[get_settings]`.

### ARCH-03: `create_all()` on startup
- [main.py:22-25](../../backend/app/main.py#L22-L25) and [db.py:37-42](../../backend/app/db.py#L37-L42) run on every boot in every environment. On a fresh database that never ran Alembic, `create_all` builds tables with no `alembic_version` row. The first `alembic upgrade head` afterwards then fails with "relation already exists". On an existing database it silently papers over a forgotten migration. The README says migrations are authoritative.
- **Better:** gate it behind `AUTO_CREATE_TABLES=true` (dev and tests only), or run `alembic upgrade head` in the startup or deploy script.

### ARCH-04: Stringly-typed JSON contracts
- `AutomationRuleBase.trigger_json: list[dict]`, `action_json: dict` ([schemas.py:239-245](../../backend/app/schemas.py#L239-L245)), and `BulkAction.action: str` ([schemas.py:193](../../backend/app/schemas.py#L193)) accept anything. Validation happens only implicitly at evaluation time (`int(value)`, `RejectionReason(reason)`), and failures surface as 500s or silent no-ops (BUG-08, BUG-09). The field name is resolved with `getattr(candidate, field, None)` on the ORM object ([automation.py:36-37](../../backend/app/services/automation.py#L36-L37)), so any attribute name is "valid", including `parsed_text` or `tenant_id`.
- **Better:** Pydantic discriminated unions, e.g. `Condition = NumericCondition | StringCondition | MissingCountCondition` with `field: Literal["overall_score","job_match_pct",…]`, `Action = RejectAction | MoveAction | AssignAction`, and `BulkAction.action: Literal[...]`. The JSON storage stays flexible, but what gets stored is guaranteed to be valid.

### ARCH-05: Business logic in routers
- Upload quota and size policy, bulk-action dispatch, analytics assembly (`routers/analytics.py:38-85`), and search filtering and ranking (`routers/search.py`) live in route handlers. Services exist for some concerns but not these, so the logic can't be reused (for example by a future email-ingestion path from the README roadmap) or unit-tested without HTTP.
- Inline imports inside functions (`from sqlalchemy import func` in `jobs.py:43`, `from app.models import User` in `candidates.py:213`, `keyword_matcher` in `search.py:62`) hint at a fear of import cycles that doesn't actually exist.
- **Better:** an `upload_service.accept_batch(...)`, a `search_service`, and analytics builders that take a job id and run SQL aggregates (see PERF-05).

### ARCH-06: Fabricated scores for filtered candidates
- Tier 0 and Tier 1 filters set `overall_score=1.0` ([cascade.py:74](../../backend/app/services/cascade.py#L74), [cascade.py:96](../../backend/app/services/cascade.py#L96)). Those values feed `avg_overall_score`, the score histogram, and search sorting as if a model had scored the candidate 1/10. Tier-0 `job_match_pct` is "coverage × 100", while Tier-1 `job_match_pct` is the BM25 blend, so one column carries three different metrics depending on tier.
- **Better:** leave `overall_score` and `job_match_pct` null for filtered candidates, and store `filter_reason` and the gate metric in their own columns. Analytics should filter on `score_status='scored'`.

### ARCH-07: Hand-maintained API contract
- [frontend/src/api/client.ts](../../frontend/src/api/client.ts) duplicates every enum and schema by hand and has already drifted: `tier_reached`, `cache_hit`, `est_cost_usd` (BUG-06), and `Health.today_cost_usd`. `patchCandidate(Partial<Candidate>)` permits sending read-only fields.
- **Better:** generate types from `/openapi.json` (for example `openapi-typescript`, a dev dependency only) in the build, or at least a CI check that diffs the generated output against the committed version.

### ARCH-08: No stage transition model
- Any stage can move to any other (`new → hired → new` was accepted, see BUG-16's test run). `rejection_reason` can be set without `rejected` (BUG-16). Automation `move` can move to `rejected` with no reason. Terminal-stage protection exists only inside automation.
- **Better:** a small transition table (allowed `from → to`), with a reason required for `rejected`, enforced in `change_stage`. That is also the natural home for setting `ai_screened` after scoring (BUG-11).

### ARCH-09: Dead, stale, and legacy code
- `ratelimit.py:60-62`: the unreachable cleanup branch.
- `pipeline.py:149-153`: the Tier-2 branch of the reject-reason mapping, which can never be reached.
- `config.py:17,72-74`: the `anthropic_api_key` legacy alias.
- `schemas.py:35,38`: comments about "Claude" and `client.messages.parse`, which are no longer the implementation.
- `similarity.py:23,26`: unused settings import.
- `routers/auth.py:9-10`: `Response` and `FastAPIResponse` imported twice under different names.
- `AnalyticsOut.top_missing_keywords`: a legacy duplicate of `skill_gaps`.
- `requirements.txt:5`: unused `psycopg2` (BUG-05).
- `test_api.py` FakeLLM docstring: still mentions an `embed` method that no longer exists.
- `frontend/tsconfig.tsbuildinfo`: generated but gitignored, which is fine.
- **Better:** delete them. Each is small, but together they mislead readers about how the system works.

### ARCH-10: Documentation drift
- The README links to a "Configuration" section ([README.md:371](../../README.md#L371)) that doesn't exist, and the repo has **no `.env.example`**. It was deleted in commit `065e077`, so new developers can't discover required variables such as `COOKIE_SECURE` or `TIER*` without reading `config.py`.
- The README claims Tier 2 can reject, and that "uploads … rejected atomically" (see PERF-13). The cascade docstring claims prompt caching.
- The test instructions don't mention `TEST_DATABASE_URL` or the `.env` interference (BUG-14).
- **Better:** restore `.env.example` with every setting and a short comment per line, add the Configuration section, and correct the claims.

### ARCH-11: Testing gaps and fragility
- **Exists (72 tests, all passing once isolated):** API happy paths, auth, tenant isolation, cascade branching with a fake LLM, rate limiter, deterministic scorers, BM25.
- **Missing:**
  - **Frontend:** zero tests. No Vitest, React Testing Library, or Playwright. Nothing guards the polling logic, error rendering, or the contract drift.
  - **LLM layer:** no tests for `_structured` (fallback order, JSON retry, usage recording), `_extract_json` edge cases, or the failure semantics behind BUG-01/02.
  - **PDF parsing:** no test at all. Only TXT and DOCX are tested.
  - **Analytics math:** histogram buckets (BUG-10), funnel (BUG-11), cost attribution (BUG-03).
  - **Automation:** validation and robustness (BUG-08/09), cross-tenant references (SEC-07).
  - **Security regressions:** XFF spoofing (SEC-01; the current test `test_x_forwarded_for_is_used` actually asserts the vulnerable behavior), CSV injection (SEC-04), token revocation (SEC-05).
  - **Realistic Tier-1 fixtures** with off-domain CVs that share common English with the JD (BUG-04).
- **Fragility:** tests depend on the developer `.env` (BUG-14). `test_ratelimit.py:52,62,74` uses `pytest.raises(Exception)` (ruff B017), which would also pass on unrelated errors. `test_ats.py` imports the `client` fixture by name, which triggers 23 F811 warnings. Prefer moving it to `conftest.py`.
- See [TEST_RESULTS.md](TEST_RESULTS.md) §6 for a prioritized list of test cases to add.

### ARCH-12: No enforced tooling
- There's no `pyproject.toml`, ruff, black, or mypy config, no ESLint or Prettier in `frontend/package.json`, no pre-commit, and no CI workflow (`.github/` is absent). Ruff with default rules reports 71 findings. Most are FastAPI idioms (B008) and the fixture pattern (F811); the real ones are B904 (`search.py:105`) and B017 (above).
- **Better:** add `ruff` (lint + format) and `mypy --strict` on `app/services` for the backend, ESLint with `eslint-plugin-react-hooks` for the frontend, and a CI job that runs both test suites, `tsc`, `pip-audit`, and `npm audit`.

### ARCH-13: Failures encoded as values
- `cv_parser.parse_cv` "never raises", which is reasonable for parsing. `ProviderLLMService` also never raises: it returns fabricated defaults (`overall_score=1`, empty criteria). Callers can't tell "the model said this" from "the model was unavailable", and that design choice is the root cause of BUG-01 and BUG-02.
- **Better:** keep "never crash the batch" at the **pipeline** boundary (it already catches exceptions per candidate), and let the LLM layer raise typed errors.

### ARCH-14: Hand-rolled BM25
- A from-scratch BM25 is fine for teaching and for tiny corpora, but here it is (a) used incorrectly for the Tier-1 gate (single-document corpus, BUG-04) and (b) re-run in Python over every CV on every search (PERF-04). PostgreSQL full-text search (`tsvector`, `ts_rank_cd`, built-in stop-word dictionaries, GIN indexes) handles stemming and stop words and runs inside the database with no new dependency.
- **Better:** use Postgres FTS for search. For the gate, rely primarily on skill coverage and must-haves (deterministic, explainable) and keep lexical similarity as a secondary signal computed against a real corpus.

## 4. Naming and style notes (minor)
- Overall naming is clear and consistent. Docstrings are good. Type hints are present on almost all backend functions.
- `analytics_service` is imported as `A` (`routers/analytics.py:20`), and `automation_svc` and `usage_svc` are aliased inconsistently. Use one convention.
- `CandidateOut.applied_at` is optional in the schema but never null in the model.
- The frontend has large page components (`SignUp.tsx` 610 lines, `Onboarding.tsx` 493, `Analytics.tsx` 430) mixing data fetching, state, and presentation. Extract hooks (`useCandidates(jobId)`) and subcomponents once they need changes.
