# OrbitTalent: Project Audit, Executive Summary

**Audit date:** 2026-12-26 · **Commit:** `b68e3b0` (`main`, clean tree) · **Scope:** backend (FastAPI/SQLAlchemy/PostgreSQL), frontend (React/TS/Vite), migrations, tests, dependencies, git history, in-repo deployment config.

**Reports in this folder:**
- [BUGS_AND_ISSUES.md](BUGS_AND_ISSUES.md)
- [SECURITY_AUDIT.md](SECURITY_AUDIT.md)
- [ARCHITECTURE_AND_CODE_QUALITY.md](ARCHITECTURE_AND_CODE_QUALITY.md)
- [PERFORMANCE_AND_RELIABILITY.md](PERFORMANCE_AND_RELIABILITY.md)
- [IMPROVEMENT_ROADMAP.md](IMPROVEMENT_ROADMAP.md)
- [TEST_RESULTS.md](TEST_RESULTS.md)

## Overall health

**Verdict: a well-structured, well-documented MVP that is not yet safe to rely on for real hiring decisions or to expose publicly on a shared paid API key.**

The codebase is readable and consistently organized, and it's better documented than most projects of its size. Tenant isolation is applied
consistently, there are no SQL-injection or XSS vectors, passwords are hashed correctly, migrations are in sync with the models, the TypeScript
type-checks cleanly, and the 72 existing backend tests pass once isolated from the local `.env`.

The weaknesses sit in exactly the areas the product's value depends on:
- **Scoring correctness.** A provider outage is recorded as a real 1/10 score, which can auto-reject candidates. The free Tier-1 gate passes clearly irrelevant CVs. The keyword matcher credits skills a candidate doesn't have.
- **Cost truthfulness and control.** Per-candidate cost includes other tenants' usage. Spend limits can be bypassed by deleting jobs or creating accounts, and the auth rate limiter is defeated by one spoofed header.
- **Reliability of background scoring.** It runs in-process, with no timeouts, retries, or recovery, and candidates can stay "pending" forever while the UI polls every 2 seconds.

| Dimension | Assessment |
|---|---|
| Code quality and readability | **Good.** Clear naming, docstrings, type hints, small modules |
| Architecture | **Adequate for an MVP.** A clean deterministic/LLM split behind a protocol. Weaknesses: untyped JSON contracts, in-process jobs, logic in routers, a hand-maintained API contract |
| Functional correctness | **Fair.** Core flows work, but 5 high-severity correctness bugs affect scoring, cost, and installation |
| Security | **Fair.** No critical flaws and solid isolation fundamentals, but 2 high-severity abuse paths (rate-limit bypass, LLM-spend bypass) plus vulnerable dependencies on the upload and auth paths |
| Performance | **Fine at demo scale, linear at growth.** Search takes 2 s and job deletion 2.7 s at 2,000 candidates. Lists are unpaginated and polled |
| Testing | **Partial.** 72 meaningful backend tests. Zero frontend tests. No PDF, LLM-layer, or analytics-math tests. The suite fails on a normal dev machine |
| Operability | **Weak.** No structured logging or metrics, the health check ignores the DB, and there's no CI |

## Issue counts (unique findings, no duplicates across reports)

| Report | Critical | High | Medium | Low | Total |
|---|---|---|---|---|---|
| Bugs and functional issues (BUG) | 0 | 5 | 9 | 10 | 24 |
| Security (SEC) | 0 | 2 | 7 | 5 | 14 |
| Performance and reliability (PERF) | 0 | 1 | 6 | 6 | 13 |
| Architecture and code quality (ARCH) | 0 | 0 | 4 | 10 | 14 |
| **Total** | **0** | **8** | **26** | **31** | **65** |

Of these, **34 were confirmed by executing code** against an isolated database (see TEST_RESULTS §4), by measurement, or by tool output (plus SEC-06 partially). The rest are confirmed by
code inspection or labeled **Potential**. No finding was assumed without evidence. Dependency advisories (11 npm, 34 pip) are counted once, as SEC-09.

## Main strengths
1. Thoughtful cascade design, with a testable `LLMService` protocol and pure deterministic engines.
2. Consistent tenant scoping, with 404-on-foreign-access in every router.
3. A single choke point for stage transitions, with append-only history.
4. Alembic migrations that apply from empty and match the models exactly.
5. Strict TypeScript with no type errors. Consistent TanStack Query usage. No raw HTML rendering.
6. No secrets in git history (verified with masking). `.env` is properly ignored.

## Main weaknesses
1. Failures are encoded as plausible values (fabricated scores, empty criteria) instead of errors.
2. Untyped JSON contracts for automation rules and bulk actions. Every rule bug traces back here.
3. In-process, non-durable background scoring with unbounded LLM timeouts.
4. Front/back contract drift: the UI reads fields the API never sends.
5. Analytics math errors (histogram, funnel, cost attribution) that make dashboards misleading.
6. Test and tooling gaps: no frontend tests, no CI, and test runs depend on the developer `.env`.

## Most important risks
1. **Wrong hiring outcomes.** BUG-01 (outage leads to auto-reject), BUG-04 (irrelevant CVs pass), BUG-13 (false skill matches), SEC-03 (prompt injection can steer scores and automation).
2. **Uncontrolled spend on the operator's API key.** SEC-01 + SEC-02 together allow unlimited accounts and uploads. `extract-criteria` is unthrottled.
3. **Misleading business metrics.** BUG-03 (cost), BUG-06 (tier and cost hidden in the UI), BUG-10/11 (histogram, funnel), BUG-12 (timestamps 2 h off on this server).
4. **Operational fragility.** PERF-01 / BUG-07 (lost or stuck scoring jobs), BUG-05 (clean install can't connect to the DB).
5. **Personal-data handling.** CVs are personal data with no retention or deletion policy, sessions can't be revoked (SEC-05), and attacker-controlled CV content flows into CSV exports (SEC-04).

## Readiness assessment

| Use | Ready? |
|---|---|
| Internal demo with trusted users and a capped API key | **Yes**, with the caveats above |
| Pilot with real recruiters on real candidates | **Not yet.** Complete Roadmap Phase 1 and items 2.1–2.3, 2.5–2.7 first |
| Public self-serve sign-up | **No.** Requires Phase 1 + Phase 2 (abuse controls, dependency upgrades, durable queue, input limits) |

## Top 10 actions (in priority order)
1. **Make LLM failures explicit.** Mark the candidate `failed`, skip automation, and never overwrite criteria on failure (BUG-01, BUG-02). *M*
2. **Fix client-IP trust and add per-account login throttling** (SEC-01). *S*
3. **Add real spend controls:** ledger-based atomic quota, per-tenant and global daily cost caps, a rate-limited `extract-criteria` (SEC-02). *M*
4. **Fix `requirements.txt` (psycopg 3) and pin all dependencies,** then apply the security upgrades for python-multipart, starlette/FastAPI, PyJWT, pdfplumber/pdfminer, and react-router (BUG-05, SEC-09). *S–M*
5. **Validate automation rules with typed schemas.** Check ownership on update, implement or remove "shortlist", and make rule failures non-destructive (BUG-08, BUG-09, SEC-07). *M*
6. **Attribute LLM cost per candidate** (`usage_records.candidate_id`) and expose tier and cost in `CandidateOut` (BUG-03, BUG-06). *S*
7. **Rebuild the Tier-1 gate and fix keyword-matching boundaries,** with realistic regression fixtures (BUG-04, BUG-13). *M*
8. **Move scoring to a durable queue** with explicit timeouts, retries, a stale-job reaper, a re-score endpoint, and a capped polling UI (PERF-01, BUG-07). *L*
9. **Neutralize CSV formulas, add session revocation, and enforce input limits** including PDF page caps (SEC-04, SEC-05, SEC-06, BUG-16). *M*
10. **Make tests trustworthy and enforced:** isolate `conftest.py` from `.env`, add CI with Postgres, `tsc`, `pip-audit`, and `npm audit`, and add the tests listed in TEST_RESULTS §6 alongside each fix (BUG-14, ARCH-11, ARCH-12). *M*

## What was and wasn't tested
**Tested by execution:**
- The full backend pytest suite (two configurations)
- 33 scripted probes (plus follow-up checks) through the real FastAPI app on an isolated database, with fake LLMs
- Alembic upgrade and drift check
- A 2,000-candidate timing pass
- `tsc` type-check and a production `vite build`
- `npm audit` and `pip-audit`
- `ruff`
- A git-history secret scan

**Not tested:**
- Live LLM behavior (no key use or data sent to the provider; the smoke test is skipped)
- Frontend tests (none exist)
- A manual browser walkthrough and accessibility
- Malicious PDF and DOCX files
- Load and concurrency tests
- A clean install
- The deployed environment (production host not contacted)
- Alembic downgrades

Details and the reasons are in TEST_RESULTS §5. One environment artifact remains: the empty `orbittalent_audit_test` database on the local PostgreSQL server (safe to drop).
