# Bugs and Functional Issues

Audit date: 2026-12-26 · Commit audited: `b68e3b0` (branch `main`, clean tree)

This file covers **functional defects**: wrong results, broken features, crashes, and broken tooling.
Security findings are in [SECURITY_AUDIT.md](SECURITY_AUDIT.md) (`SEC-*`), performance and reliability in
[PERFORMANCE_AND_RELIABILITY.md](PERFORMANCE_AND_RELIABILITY.md) (`PERF-*`), and design and code quality in
[ARCHITECTURE_AND_CODE_QUALITY.md](ARCHITECTURE_AND_CODE_QUALITY.md) (`ARCH-*`). Each finding appears in one
file only. The others cross-reference it by ID.

**Evidence levels**
- **Confirmed (executed)**: reproduced by running code against the isolated audit database (see [TEST_RESULTS.md](TEST_RESULTS.md) §4).
- **Confirmed (inspection)**: the defect follows deterministically from the code, but it was not executed.
- **Potential**: a plausible risk that depends on runtime conditions not reproduced here.

**Severity**: Critical / High / Medium / Low. **Priority**: P1 (fix now) → P4 (when convenient).

## Summary

| ID | Title | Severity | Priority | Evidence |
|----|-------|----------|----------|----------|
| BUG-01 | LLM outage is recorded as a real 1/10 score and can trigger auto-reject | High | P1 | Confirmed (executed) |
| BUG-02 | A failed criteria extraction wipes the job's existing criteria | High | P1 | Confirmed (executed) |
| BUG-03 | Per-candidate cost counts every tenant's LLM usage | High | P1 | Confirmed (executed) |
| BUG-04 | Tier-1 similarity gate passes clearly irrelevant CVs | High | P1 | Confirmed (executed) |
| BUG-05 | `requirements.txt` lacks the DB driver the app uses | High | P1 | Confirmed (inspection) |
| BUG-06 | UI always shows "Tier 0" and never shows cost: API omits telemetry fields | Medium | P2 | Confirmed (executed) |
| BUG-07 | Candidates can stay `pending`/`processing` forever, and the UI polls forever | Medium | P2 | Confirmed (executed) |
| BUG-08 | "Shortlist" automation action does nothing but reports success | Medium | P2 | Confirmed (executed) |
| BUG-09 | Malformed or invalid automation rules crash the endpoint and fail candidates | Medium | P2 | Confirmed (executed) |
| BUG-10 | Score-distribution histogram silently drops most scores | Medium | P2 | Confirmed (executed) |
| BUG-11 | Funnel and conversion analytics are structurally wrong | Medium | P2 | Confirmed (executed) |
| BUG-12 | Timestamps are stored in server-local time and returned without an offset | Medium | P2 | Confirmed (executed) |
| BUG-13 | Keyword matcher false positives for short or common-word skills | Medium | P2 | Confirmed (executed) |
| BUG-14 | Test suite fails (34/73) on a normal developer machine | Medium | P2 | Confirmed (executed) |
| BUG-15 | CVs can be uploaded to draft jobs with no criteria, bypassing the free tiers | Low | P3 | Confirmed (executed) |
| BUG-16 | Input validation gaps: 500 errors and inconsistent data | Low | P3 | Confirmed (executed) |
| BUG-17 | ATS scorer heuristics: dead regex and phone false positives | Low | P3 | Confirmed (executed) |
| BUG-18 | `missing_count_gte` counts every missing keyword, not missing required skills | Low | P3 | Confirmed (inspection) |
| BUG-19 | "Extract with AI" persists criteria before the user confirms and resets custom weights | Low | P3 | Confirmed (inspection) |
| BUG-20 | Frontend has no global 401 handling, so expired sessions leave a broken app | Low | P3 | Confirmed (inspection) |
| BUG-21 | Error messages render badly: 422 arrays become `[object Object]`, plus an "Error:" prefix | Low | P4 | Confirmed (inspection) |
| BUG-22 | Cost estimates use the wrong price for fallback models, and default prices don't match default models | Low | P3 | Confirmed (inspection) |
| BUG-23 | Valid Tier-2 responses with more than 5 gaps are rejected, forcing a costly escalation | Low | P4 | Potential |
| BUG-24 | Automation runs inconsistently across paths | Low | P4 | Confirmed (inspection) |

---

## BUG-01: LLM outage is recorded as a real 1/10 score and can trigger auto-reject
- **Severity / Priority:** High / P1
- **Files:** [backend/app/services/llm.py:246-248](../../backend/app/services/llm.py#L246-L248), [backend/app/services/llm.py:280-282](../../backend/app/services/llm.py#L280-L282), [backend/app/services/cascade.py:126-153](../../backend/app/services/cascade.py#L126-L153), [backend/app/services/pipeline.py:160-164](../../backend/app/services/pipeline.py#L160-L164)
- **Description:** When every model fails (network error, 403, quota, or invalid JSON twice), `_structured()` returns `None`. `deep_score()` then substitutes `CandidateScoreLLM(overall_score=1, job_match_pct=0, reasoning="No structured output returned.")`. The cascade treats that as a genuine Tier-3 result (`status=scored`). Automation rules then run on it.
- **Steps to reproduce (executed):** Create a rule `overall_score < 5 → reject (low_ai_score)`. Make the LLM service return no structured output (`_structured → None`). Upload a strong CV.
- **Expected:** The candidate is marked `failed` (or retried), is excluded from ranking and averages, and no automated action is taken.
- **Actual:** `score_status=scored, overall_score=1.0, stage=rejected, rejection_reason=low_ai_score`. A provider outage auto-rejects qualified candidates and is indistinguishable from a real low score in analytics.
- **Root cause:** Failure is signalled by a "safe default" value instead of an error, and callers can't tell the two apart.
- **Recommended solution:** Raise a dedicated `LLMCallError` (or return a result type with an `ok` flag) from `quick_score`/`deep_score`. In the pipeline, set `score_status=failed` with a clear message, skip automation, and allow re-scoring (see PERF-01 for retries).

## BUG-02: A failed criteria extraction wipes the job's existing criteria
- **Severity / Priority:** High / P1
- **Files:** [backend/app/services/llm.py:219](../../backend/app/services/llm.py#L219), [backend/app/routers/jobs.py:115-137](../../backend/app/routers/jobs.py#L115-L137)
- **Description:** On LLM failure, `extract_criteria()` returns an empty `ScoringCriteriaLLM()`. The router writes it unconditionally over `required_skills`, `preferred_skills`, `min_years`, and `must_haves`, and resets `weights`. It returns **200 OK**.
- **Steps to reproduce (executed):** Save criteria `required_skills=["Python","AWS"]`, then call `POST /jobs/{id}/extract-criteria` while the provider fails.
- **Expected:** A 502/503 error, with existing criteria unchanged.
- **Actual:** 200, and `required_skills=[]`. Every later upload then passes Tier 0 (no required skills means coverage 1.0, see BUG-15) and goes to paid tiers.
- **Recommended solution:** Treat a `None` result as an error and return 502 without touching the DB. Optionally refuse to save an extraction with no skills.

## BUG-03: Per-candidate cost counts every tenant's LLM usage
- **Severity / Priority:** High / P1
- **Files:** [backend/app/services/pipeline.py:136-141](../../backend/app/services/pipeline.py#L136-L141)
- **Description:** Per-candidate cost is `SUM(cost_usd) FROM usage_records WHERE created_at >= started_at`. There is no filter on tenant or candidate and no upper time bound. Any LLM call made anywhere after this candidate started (other tenants' uploads, other candidates, criteria extraction) is added to this candidate's `est_cost_usd`, and therefore to the job's `est_total_cost_usd`.
- **Steps to reproduce (executed):** Tenant A's candidate is processed with a zero-cost fake LLM. During processing, tenant B records one $1.50 call.
- **Expected:** Tenant A's job cost is $0.
- **Actual:** Tenant A's job shows `est_total_cost_usd = 1.5`. Cost analytics are wrong under any concurrency, and tenant B's spend leaks into tenant A's dashboard (cross-tenant information leak, low impact).
- **Recommended solution:** Add a nullable `candidate_id` FK to `UsageRecord` and pass it through `LLMService` calls (or have `_structured` return the usage it recorded). Then sum `WHERE candidate_id = :id`. Do not attribute cost by time windows.

## BUG-04: Tier-1 similarity gate passes clearly irrelevant CVs
- **Severity / Priority:** High / P1 (this is the product's core cost-saving mechanism)
- **Files:** [backend/app/services/similarity.py:129-148](../../backend/app/services/similarity.py#L129-L148), [backend/app/services/similarity.py:31-36](../../backend/app/services/similarity.py#L31-L36), [backend/app/services/similarity.py:53-55](../../backend/app/services/similarity.py#L53-L55)
- **Description:** `job_similarity()` scores the JD (as the query) against a one-document corpus containing only the CV:
  1. With `n=1`, every term gets the same IDF (`ln(1+0.5/1.5) ≈ 0.288`), so BM25 has no notion of rare vs. common terms.
  2. There's no stop-word removal. "the", "and", "to", "with", "our", "team", and similar words score as much as "python".
  3. Query tokens are not de-duplicated, so a long JD repeats common words many times.
  4. The soft cap `raw/(raw+5)` saturates quickly. Any English CV vs. a long JD gets close to the full 60-point BM25 share.
- **Steps to reproduce (executed):** Head-chef CV vs. a Senior Backend Engineer JD (`required = Python, FastAPI, PostgreSQL, AWS`).
- **Expected:** Well below the 35/100 threshold (`TIER1_MIN_SIMILARITY=0.35`), so it's filtered for free.
- **Actual:** `similarity = 60.2`, so the CV passes to paid Tier 2. The existing unit test (`test_tier1_similarity_gate_filters_unrelated_cv`) passes only because its fixtures share almost no vocabulary.
- **Recommended solution:** Score the CV against a corpus of the job's existing CVs plus a background corpus (or precomputed IDF), or drop BM25 for this gate. Remove stop words and de-duplicate query terms. Build the gate primarily on required-skill coverage and must-haves. Add regression tests with realistic off-domain CVs that share common English vocabulary with the JD.

## BUG-05: `requirements.txt` lacks the DB driver the app uses
- **Severity / Priority:** High / P1 (a clean install can't start the app)
- **Files:** [backend/requirements.txt:5](../../backend/requirements.txt#L5), [backend/app/config.py:31](../../backend/app/config.py#L31), [backend/tests/conftest.py:15-18](../../backend/tests/conftest.py#L15-L18)
- **Description:** Every configured URL uses the `postgresql+psycopg` dialect (psycopg **3**). `requirements.txt` lists only `psycopg2`, unpinned, which SQLAlchemy uses only for `postgresql+psycopg2://`. The local `.venv` works only because `psycopg 3.2.3` and `psycopg-binary` were installed separately (`pip list`).
- **Expected:** `pip install -r requirements.txt && uvicorn app.main:app` works on a fresh machine.
- **Actual:** By inspection, `create_engine` raises `ModuleNotFoundError: No module named 'psycopg'` on a fresh install. A clean install was not executed.
- **Recommended solution:** Replace `psycopg2` with a pinned `psycopg[binary]==3.2.3`, and pin every dependency (consider a lock file).

## BUG-06: UI always shows "Tier 0" and never shows cost: API omits telemetry fields
- **Severity / Priority:** Medium / P2
- **Files:** [backend/app/schemas.py:135-161](../../backend/app/schemas.py#L135-L161), [frontend/src/api/client.ts:132-135](../../frontend/src/api/client.ts#L132-L135), [frontend/src/components/common.tsx:144-146](../../frontend/src/components/common.tsx#L144-L146), [frontend/src/pages/CandidatesDashboard.tsx:223-226](../../frontend/src/pages/CandidatesDashboard.tsx#L223-L226), [frontend/src/pages/CandidateDetail.tsx:95-99](../../frontend/src/pages/CandidateDetail.tsx#L95-L99)
- **Description:** The TS `Candidate` type declares `tier_reached`, `cache_hit`, and `est_cost_usd`. `CandidateOut` doesn't serialize them. At runtime they are `undefined`, so `TierBadge` falls back to `TIER_META[0]` for every candidate, and the cost and "cached" chips never render. Likewise, `Health.today_cost_usd` (client.ts:243) is never returned by `/health`.
- **Evidence (executed):** The upload response keys lack all three fields, and `/health` returns only `status`, `llm_enabled`, and `provider`.
- **Recommended solution:** Add the fields to `CandidateOut` (or remove them from the UI). Generate TS types from the OpenAPI schema to stop this kind of drift (ARCH-07).

## BUG-07: Candidates can stay `pending`/`processing` forever, and the UI polls forever
- **Severity / Priority:** Medium / P2
- **Files:** [backend/app/services/pipeline.py:88-97](../../backend/app/services/pipeline.py#L88-L97), [backend/app/routers/candidates.py:58-67](../../backend/app/routers/candidates.py#L58-L67), [frontend/src/pages/CandidatesDashboard.tsx:42-47](../../frontend/src/pages/CandidatesDashboard.tsx#L42-L47)
- **Description:**
  1. With no LLM key, the pipeline deliberately leaves candidates `pending`. `pending` also means "not processed yet", so the UI can't tell the two states apart and refetches the full candidate list every 2 s for as long as the page is open (see PERF-03 for payload size).
  2. If the process restarts or crashes while BackgroundTasks are queued or running, rows stay `pending`/`processing` permanently. There's no reaper, retry, or "re-score" endpoint.
- **Evidence (executed):** No-LLM upload, then `score_status = "pending"` after the pipeline finished. Point 2 is by inspection.
- **Recommended solution:** Add a distinct status (for example `deterministic_only`/`awaiting_llm`). Stop polling after a maximum duration. Add a startup or periodic job that re-queues stale `processing` rows, and a `POST /candidates/{id}/rescore` endpoint (see PERF-01).

## BUG-08: "Shortlist" automation action does nothing but reports success
- **Severity / Priority:** Medium / P2
- **Files:** [frontend/src/pages/Automation.tsx:62-66](../../frontend/src/pages/Automation.tsx#L62-L66), [frontend/src/pages/Automation.tsx:166](../../frontend/src/pages/Automation.tsx#L166), [backend/app/services/automation.py:90-118](../../backend/app/services/automation.py#L90-L118), [backend/app/services/automation.py:178-185](../../backend/app/services/automation.py#L178-L185)
- **Description:** The UI offers "Shortlist" and saves `action_json={"type":"shortlist"}`. `_apply_rule` handles only `reject`, `move`, and `assign`, so it returns `None`. `apply_rules_to_candidates` still adds the candidate to `matched_ids`, and the UI says "Applied to N candidates". In the pipeline, the first matching (no-op) rule also stops lower-priority rules from running.
- **Evidence (executed):** `{'applied': 1, 'matched_candidate_ids': [7]}`, and the stage is still `new`.
- **Recommended solution:** Map `shortlist` to `move → shortlisted` (or remove the option). Count a candidate only when `_apply_rule` actually did something. Validate `action_json` with a schema (see BUG-09 / ARCH-04).

## BUG-09: Malformed or invalid automation rules crash the endpoint and fail candidates
- **Severity / Priority:** Medium / P2
- **Files:** [backend/app/schemas.py:239-245](../../backend/app/schemas.py#L239-L245), [backend/app/services/automation.py:46-47](../../backend/app/services/automation.py#L46-L47), [backend/app/services/automation.py:115-117](../../backend/app/services/automation.py#L115-L117), [backend/app/services/pipeline.py:163-173](../../backend/app/services/pipeline.py#L163-L173)
- **Description:** `trigger_json: list[dict]` and `action_json: dict` are accepted without validation.
  - `{"op":"missing_count_gte","value":"abc"}` is saved (201), and then `POST /automation-rules/apply` returns **500** (`int("abc")`).
  - `{"type":"assign","recruiter_id":999999}` is saved. Applying returns **500** (FK violation). In the upload pipeline, the same rule throws at commit and the `except` block rolls back, so **the candidate's entire scoring result, including paid LLM output, is discarded** and the row is marked `failed` with a raw SQL error message.
- **Evidence (executed):** Both 500s were reproduced. The pipeline candidate ended with `status=failed, error="IntegrityError: (psycopg.errors.ForeignKeyViolation)…"`.
- **Recommended solution:** Use Pydantic discriminated unions for conditions (field from an allow-list, typed value per op) and actions (validate `recruiter_id` belongs to the tenant, `stage` is a valid enum value). Evaluate rules defensively: one bad rule is logged and skipped rather than discarding the score. Commit scoring results before running automation.

## BUG-10: Score-distribution histogram silently drops most scores
- **Severity / Priority:** Medium / P2
- **Files:** [backend/app/services/analytics_service.py:19](../../backend/app/services/analytics_service.py#L19), [backend/app/services/analytics_service.py:46-56](../../backend/app/services/analytics_service.py#L46-L56)
- **Description:** The buckets are the closed integer ranges `(1,2),(3,4),(5,6),(7,8),(9,10)`. Scores are floats: Tier 2 produces `1 + pct/100*9` with one decimal, and Tier 3 can return any float. Any score in (2,3), (4,5), (6,7), or (8,9) matches no bucket and is dropped.
- **Evidence (executed):** Scores `[2.5, 4.6, 6.3, 8.5, 9.0]` give a histogram total of **1** (only 9.0 counted).
- **Recommended solution:** Use half-open intervals (`lo <= s < hi`, with the last bucket inclusive), or `bucket = min(int((s-1)//2), 4)`. Also exclude cascade-filtered rows, which carry a synthetic `overall_score=1.0` (see ARCH-06).

## BUG-11: Funnel and conversion analytics are structurally wrong
- **Severity / Priority:** Medium / P2
- **Files:** [backend/app/services/analytics_service.py:59-83](../../backend/app/services/analytics_service.py#L59-L83), [backend/app/services/pipeline.py:122-164](../../backend/app/services/pipeline.py#L122-L164)
- **Description:**
  1. A candidate counts as having "reached" a stage only if an event targeted that exact stage. Nothing in the backend ever sets `ai_screened` or `qualified` (grep confirms they are referenced only in `models.py`). Scored candidates stay in `new`, so new→ai_screened conversion is always 0%, and every later conversion is `None` (division by 0) or arbitrary.
  2. A recruiter moving `new → shortlisted` directly doesn't count as passing through the intermediate stages, so stage counts aren't monotonic and conversions can exceed 100%.
- **Evidence (executed):** Two candidates moved new→shortlisted give `ai_screened conv = 0.0`, then `qualified = None`, and `shortlisted = None`.
- **Recommended solution:** Compute "reached stage *k*" as "reached any stage with index ≥ *k* in `STAGE_FUNNEL_ORDER`" (cumulative funnel). Have the pipeline move successfully scored candidates to `ai_screened` with a recorded event.

## BUG-12: Timestamps are stored in server-local time and returned without an offset
- **Severity / Priority:** Medium / P2
- **Files:** [backend/app/models.py:25-26](../../backend/app/models.py#L25-L26), and every `DateTime` column (`models.py:92,114,131,223,225,261,302`), [backend/app/schemas.py](../../backend/app/schemas.py) (all `datetime` fields)
- **Description:** `_utcnow()` returns an **aware** UTC datetime, but the columns are `timestamp without time zone`. PostgreSQL converts the value to the **session time zone** on insert. The local server's time zone is `Africa/Cairo`. Values come back naive and are serialized with no offset, so browsers in other time zones display wrong times. The CSV export, and any comparison with Python-side aware datetimes, are also affected.
- **Evidence (executed):** `created_at = '2026-12-26T19:29:36'` (no offset) while UTC was 17:29, a +2.00 h skew.
- **Recommended solution:** Use `DateTime(timezone=True)` (`timestamptz`) via an Alembic migration, or force `timezone=UTC` on the connection (`options='-c timezone=utc'`). Serialize with an explicit offset.

## BUG-13: Keyword matcher false positives for short or common-word skills
- **Severity / Priority:** Medium / P2 (feeds Tier 0, matched/missing lists, search filters, and automation)
- **Files:** [backend/app/services/keyword_matcher.py:13-25](../../backend/app/services/keyword_matcher.py#L13-L25), [backend/app/services/keyword_matcher.py:55-63](../../backend/app/services/keyword_matcher.py#L55-L63)
- **Description:** Alphanumeric needles are matched with `(?<![a-z0-9])…(?![a-z0-9])`, so symbols count as boundaries. As a result, `C` matches "C#" and "C++", and `R` matches "R&D". Common English words also match as skills: `Go` matches "let's go", and the alias `node` (for Node.js) matches "node". Separately, the `c#` alias list includes `.net` / `dotnet`, so a VB.NET-only CV is credited with C#.
- **Evidence (executed):** The text "Senior C# developer, R&D department… Node graph theory… Let's go!" matched `['C', 'R', 'Node.js', 'Go']`.
- **Recommended solution:** Treat `+ # .` as word characters in the boundary assertions. Keep a curated list of ambiguous skills (C, R, Go, node, ML, TS) that require context (for example "Go" only near programming terms, or case-sensitive "Go"/"R"). Remove `.net` from the C# aliases. Add tests for these cases.

## BUG-14: Test suite fails (34/73) on a normal developer machine
- **Severity / Priority:** Medium / P2
- **Files:** [backend/tests/conftest.py:14-31](../../backend/tests/conftest.py#L14-L31), [backend/app/config.py:9-11](../../backend/app/config.py#L9-L11)
- **Description:** Settings read `backend/.env`. `conftest.py` overrides some keys but not `COOKIE_SECURE`, `DAILY_UPLOAD_LIMIT`, or `MAX_UPLOAD_MB`. With `COOKIE_SECURE=true` in the developer `.env`, every session cookie is `Secure`, the `http://testserver` client never sends it back, and **34 tests fail with 401 or KeyError**. The default `TEST_DATABASE_URL` (`postgres:postgres@…/orbittalent_test`) also failed here: the credentials were rejected and that database doesn't exist.
- **Evidence (executed):** `34 failed, 38 passed, 1 skipped`. With `COOKIE_SECURE=false` set in the environment: `72 passed, 1 skipped`.
- **Recommended solution:** In `conftest.py`, pin every security- and limit-relevant setting, or instantiate `Settings(_env_file=None)` in tests. Document `TEST_DATABASE_URL`. Run tests in CI against a disposable Postgres service.

## BUG-15: CVs can be uploaded to draft jobs with no criteria, bypassing the free tiers
- **Severity / Priority:** Low / P3
- **Files:** [backend/app/routers/candidates.py:82-84](../../backend/app/routers/candidates.py#L82-L84), [backend/app/services/cascade.py:43-50](../../backend/app/services/cascade.py#L43-L50)
- **Description:** Upload doesn't check `job.status == ready`. With no criteria, `required_coverage()` returns 1.0, so Tier 0 never filters and every CV goes to paid tiers (Tier 1 is weak, see BUG-04).
- **Evidence (executed):** Upload to a `draft` job returned 202.
- **Recommended solution:** Reject uploads to non-`ready` jobs with 409 (the UI already guides users through criteria first), or require at least one required skill before LLM scoring.

## BUG-16: Input validation gaps: 500 errors and inconsistent data
- **Severity / Priority:** Low / P3
- **Files:** [backend/app/schemas.py:82-95](../../backend/app/schemas.py#L82-L95), [backend/app/schemas.py:107-109](../../backend/app/schemas.py#L107-L109), [backend/app/schemas.py:174-186](../../backend/app/schemas.py#L174-L186), [backend/app/routers/candidates.py:227-228](../../backend/app/routers/candidates.py#L227-L228)
- **Evidence (executed):**
  - `POST /jobs` with a 300-char title returns **500** (`String(255)` overflow). An empty title is accepted (201).
  - `PUT /criteria` with `min_years=-5` and `min_experience=10 > max_experience=2` returns 200.
  - `PATCH /candidates/{id}` with `experience_years=-3` and `expected_salary=-100` returns 200.
  - `PATCH /candidates/{id}` with only `rejection_reason` sets a rejection reason on a candidate in stage `new`.
- **Recommended solution:** Add `Field(min_length=1, max_length=255)`, `ge=0`, list length limits, and model validators (`min_experience <= max_experience`). Ignore or reject `rejection_reason` unless the stage is `rejected`. (Unbounded size limits are a security concern too, see SEC-06.)

## BUG-17: ATS scorer heuristics: dead regex and phone false positives
- **Severity / Priority:** Low / P3
- **Files:** [backend/app/services/ats_scorer.py:18](../../backend/app/services/ats_scorer.py#L18), [backend/app/services/ats_scorer.py:22](../../backend/app/services/ats_scorer.py#L22)
- **Evidence (executed):**
  - `r"\b(…|competenc|…)\b"` can never match "competency" or "competencies", because the trailing `\b` requires the word to end after "competenc".
  - `_PHONE_RE` matches common date formats: `'2019-2021'`, `'2015 2016'`, and `'8 2019.2020'` are all accepted as phone numbers, so CVs with no phone number pass the check. (Spaced ranges such as `2016 - 2019` did not match.)
  - The section check matches the words anywhere in the prose, not as headings.
- **Recommended solution:** Use `competenc\w*`. Require at least 9–10 digits with separators, and exclude 4-digit year runs. Match headings at the start of a line.

## BUG-18: `missing_count_gte` counts every missing keyword, not missing required skills
- **Severity / Priority:** Low / P3
- **Files:** [backend/app/services/automation.py:45-47](../../backend/app/services/automation.py#L45-L47), [backend/app/services/pipeline.py:35-43](../../backend/app/services/pipeline.py#L35-L43), [backend/app/services/cascade.py:108](../../backend/app/services/cascade.py#L108)
- **Description:** The operator is documented as "count of missing required skills" (and labeled "missing skills ≥" in the UI). `missing_keywords` actually mixes required skills, preferred skills, must-haves, and Tier-2 `top_gaps` free text. A rule like "reject if missing ≥ 2" therefore rejects candidates who meet every required skill.
- **Recommended solution:** Store `missing_required` separately, or compute it at evaluation time from the criteria.

## BUG-19: "Extract with AI" persists criteria before the user confirms and resets custom weights
- **Severity / Priority:** Low / P3
- **Files:** [backend/app/routers/jobs.py:117-136](../../backend/app/routers/jobs.py#L117-L136), [frontend/src/pages/JobSetup.tsx:54-70](../../frontend/src/pages/JobSetup.tsx#L54-L70)
- **Description:** The UI says "review and edit, then confirm", but extraction has already overwritten the stored criteria and reset `weights` to defaults. Navigating away keeps the unconfirmed AI criteria. A `ready` job keeps scoring new uploads with them.
- **Recommended solution:** Make extraction return a proposal without writing to the DB. Persist only on `PUT /criteria`.

## BUG-20: Frontend has no global 401 handling, so expired sessions leave a broken app
- **Severity / Priority:** Low / P3
- **Files:** [frontend/src/main.tsx:10-14](../../frontend/src/main.tsx#L10-L14), [frontend/src/context/auth.tsx:25-42](../../frontend/src/context/auth.tsx#L25-L42)
- **Description:** The session is hydrated once. When the 7-day JWT expires (or the cookie is cleared), `user` remains set, `RequireAuth` keeps rendering the app, and every query fails with "Not authenticated".
- **Recommended solution:** Add a `QueryCache`/`MutationCache` `onError` that clears the user and redirects to `/signin` on `ApiError.status === 401`.

## BUG-21: Error messages render badly: 422 arrays become `[object Object]`, plus an "Error:" prefix
- **Severity / Priority:** Low / P4
- **Files:** [frontend/src/api/client.ts:270-279](../../frontend/src/api/client.ts#L270-L279), [frontend/src/pages/CandidatesDashboard.tsx:53](../../frontend/src/pages/CandidatesDashboard.tsx#L53), and `setError(String(e))` throughout the pages
- **Description:** FastAPI 422 responses use `detail: [{loc,msg,…}]`, and `new ApiError(status, detail)` stringifies the array to `[object Object]`. `String(e)` adds an "Error: " / "ApiError: " prefix. `uploadCandidates` throws a plain `Error`, so callers lose the status code.
- **Recommended solution:** Normalize `detail` (join `msg` fields), display `e.message`, and throw `ApiError` from the upload path too.

## BUG-22: Cost estimates use the wrong price for fallback models, and default prices don't match default models
- **Severity / Priority:** Low / P3
- **Files:** [backend/app/config.py:63-70](../../backend/app/config.py#L63-L70), [backend/app/config.py:94-106](../../backend/app/config.py#L94-L106)
- **Description:** `price_for()` returns deep pricing only when `model == model_deep`. A fallback model standing in for the deep model is priced at the cheap rate. The default price table ($15/$75 per 1M tokens for deep, $1/$5 for cheap) doesn't correspond to the default `gpt-4o` / `gpt-4o-mini` models, so "cost saved" analytics are off by a large factor unless the operator overrides every price (verify current list prices before choosing values).
- **Recommended solution:** Use a per-model price map (for example a `MODEL_PRICES` JSON setting) and price the model actually called.

## BUG-23: Valid Tier-2 responses with more than 5 gaps are rejected, forcing a costly escalation
- **Severity / Priority:** Low / P4 · **Potential** (needs a live model to observe frequency)
- **Files:** [backend/app/schemas.py:75](../../backend/app/schemas.py#L75), [backend/app/services/llm.py:176-191](../../backend/app/services/llm.py#L176-L191), [backend/app/services/llm.py:246-248](../../backend/app/services/llm.py#L246-L248)
- **Description:** `top_gaps: max_length=5` turns a model reply with 6 gaps into a validation error. After one retry it falls back to `confidence=0`, which always escalates to the expensive Tier 3. The prompt never states the limit.
- **Recommended solution:** Truncate in a validator instead of rejecting, and state the limit in the prompt.

## BUG-24: Automation runs inconsistently across paths
- **Severity / Priority:** Low / P4
- **Files:** [backend/app/routers/automation.py:90-98](../../backend/app/routers/automation.py#L90-L98), [backend/app/services/pipeline.py:163-164](../../backend/app/services/pipeline.py#L163-L164), [backend/app/services/automation.py:1-12](../../backend/app/services/automation.py#L1-L12)
- **Description:** The pipeline applies rules to `scored` and `filtered_out` candidates, while "Apply now" considers only `scored`. With no LLM key, rules never run. The module docstring claims rules are also "evaluated at creation (auto-assign)", but no code does that. `list_rules?job_id=` hides tenant-wide rules that do apply to the job.
- **Recommended solution:** Use one eligibility function shared by both paths. Decide and document whether rules run after deterministic-only scoring. Include `job_id IS NULL` rules in the job's rule list.
