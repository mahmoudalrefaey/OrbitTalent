# OrbitTalent Implementation Roadmap

**Direction B: Human-Centered** · Planning draft · December 2026

The order in which to build what [REDESIGN_BLUEPRINT.md](REDESIGN_BLUEPRINT.md) describes, using the system in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md). **Nothing here has started.** All work happens on branches off `rebrand/human-centered`, and the application source stays untouched until Phase 0 is approved.

**Order:** foundations, then the recruiter app (which exists and has users), then marketing and onboarding, then the candidate portal (a new part of the product with backend work). Each phase ships on its own and leaves the product consistent.

| Phase | Scope | Size | Depends on |
|---|---|---|---|
| 0 | Tokens, fonts, copy deck | S | Approval of these docs |
| 1 | Core components | M | 0 |
| 2 | Recruiter app redesign | L | 1, plus backend item B1 |
| 3 | Marketing, auth, recruiter onboarding | M | 1 |
| 4 | Candidate portal | XL | 2, plus backend B2–B9 |
| 5 | Accessibility, responsive and performance hardening | M | Runs after each phase, with a final pass |

---

## Phase 0: Foundations

**Goal:** the product looks like Direction B everywhere with no layout changes, purely through tokens.

- Replace the HSL values in `frontend/src/styles.css` (`:root` and `.dark`) with DESIGN_SYSTEM §2.2. Add `--info`, `--link`, the accent tints, elevation and motion variables.
- Update `frontend/tailwind.config.js`: new colour keys, the fixed radius keys (§5), font families, shadow levels.
- Load Bricolage Grotesque and Figtree (variable, Latin subset, `display=swap`). Remove Inter.
- Retire the indigo `#3028C8` and the `.glass` utility. Search for hard-coded colours and `glass` usage, and replace them with tokens.
- Swap `frontend/src/assets/logo-*.png` usage for the SVGs from `OrbitTalent-logo/` (copied into `src/assets`, unchanged), and the favicon set from `OrbitTalent-logo/.../app/`.
- **Copy deck:** a single `copy.md` (or i18n-ready `en.json`) with every user-facing string rewritten to the voice in BRAND_IDENTITY §6. This also prepares the product for future translation.
- If the dependency upgrades from the separate security audit (Vite and dev tooling) are planned, land them **before** Phase 0 so styling work isn't rebased over a toolchain change.

**Exit criteria:** every page renders with the new palette in light and dark; no `#3028C8`, `glass` or `Inter` remains; a contrast spot check of 10 key screens matches §2.3; no change to any layout or behaviour.

## Phase 1: Core components

**Goal:** the shared building blocks from DESIGN_SYSTEM §8–§11, restyled in place.

- Restyle the existing `frontend/src/components/ui/*` (button, input, select, switch, badge, card, misc) to the specs. Keep their props stable so pages don't break.
- **New components:** `OrbitRing`, `FitLabel`, `SkillChip` / `SkillGroup`, `WhyThisFit`, `StatusBadge` (replacing `TierBadge` + `StatusTag` in `common.tsx` for recruiter-facing use), `EmptyState`, `InlineAlert`, `Toast` + live region, `Dialog` / `BottomSheet`, `Menu`, `FilterBar`, `SegmentedControl`, `Skeleton` variants, `StepProgress` (for AI work), `Avatar` (initials).
- **Decide the accessible primitive library** (Radix UI or React Aria) for dialog, menu, combobox, tabs and toast. It must support focus management and `forced-colors`.
- One shared `Motion` wrapper around framer-motion that applies the §7 tokens and `useReducedMotion()`. Replace the ad-hoc `fade` objects in pages.
- A component gallery route (`/__design`, dev only), or Storybook, showing every component in every state and both themes. This is also where axe runs.

**Exit criteria:** every component in the gallery passes axe, works by keyboard, and is checked in light, dark, reduced motion and 200 % zoom.

## Phase 2: Recruiter app redesign

**Goal:** the recruiter IA and screens from REDESIGN_BLUEPRINT §3.1 and §4.

**Backend prerequisite B1: candidate name and headline.** `CandidateOut` (`backend/app/schemas.py`) has no name; the UI falls back to filenames (audit A1). Extract `full_name`, `headline`, `location` and an `experience` list during parsing (`backend/app/services/cv_parser.py` / `pipeline.py`), store them on the candidate, and backfill existing rows. With no name found, fall back to "Unnamed candidate" plus the filename in the caption.

Order, by how often recruiters use each screen:

1. **App shell and navigation**: sidebar, top bar, bottom tab bar, skip link; routes `/app/jobs/*` → `/app/roles/*` with redirects.
2. **People tab**: merges Candidates, Interviews and Rejected; stage segmented control; list and board; filters; bulk bar.
3. **Candidate profile**: header, Why this fit, timeline, stage history, notes, original CV, admin-only Scoring details.
4. **Upload flow**: per-file step progress, partial-failure handling.
5. **Today**: replaces Dashboard. Needs a small `/overview` API change to return to-do items instead of tiles.
6. **Roles list and Create a role**: merges `JobsList.tsx` and `JobSetup.tsx` patterns.
7. **Insights tab**: merges Analytics, Skill Gaps and Overview into 3 views, each with a "View as table" toggle.
8. **Compare, Automation (sentence rules + preview), Search.**
9. **Settings → Scoring & usage (admin only)**: the new home for tier, cost and cache data.

**Exit criteria:** audit findings A1–A7 and A10 are closed; the recruiter keyboard path (BLUEPRINT §8) works end to end; no cost, tier, cache or env-var text is visible to non-admins; the backend test suite still passes.

## Phase 3: Marketing, auth and recruiter onboarding

- `Landing.tsx` rewritten around people finding each other (audit A9): a plain headline, a real product screenshot, three benefits in human terms, one coral CTA. No gradient hero, no floating elements.
- `Pricing.tsx` restyled; plan names describe teams, not model tiers.
- Sign-in / sign-up restyled; **real Terms and Privacy pages** (audit A8). Social sign-in only if it is actually implemented.
- `Onboarding.tsx` restyled with illustrations and the single sunflower-check finish.
- `NotFound.tsx` keeps "Lost in orbit" with the new illustration.
- The ~8 ink-line illustrations from BRAND_IDENTITY §7 are produced here, as themeable inline SVGs.

**Exit criteria:** audit finding A8 closed; Lighthouse accessibility 100 and performance ≥ 90 on the landing page (mobile).

## Phase 4: Candidate portal

**Goal:** REDESIGN_BLUEPRINT §3.2 and §5. This is new product scope, so it starts with a short product spec and legal review, not with UI.

**Backend prerequisites**

| # | Need | Notes |
|---|---|---|
| B2 | **Candidate accounts and role-based auth** | A `role` on users (`recruiter` / `candidate`), separate route guards (`require-auth.tsx`) and API scopes. Reuse the existing cookie/JWT auth and rate limits. |
| B3 | **Candidate profile model** | About, experience, education, skills (with source line and confidence), preferences. Candidate edits always override extracted values. |
| B4 | **CV ownership and consent** | CVs belong to the candidate; recruiters see them only for roles applied to. Consent recorded per application. |
| B5 | **Public job listings and applications** | A published/unpublished flag on roles, a public role page, an `Application` linking candidate, role, CV and status. Recruiter-uploaded candidates stay separate unless the person claims them by email. |
| B6 | **Candidate-safe match explanation endpoint** | Reuses `services/pipeline.py` and `keyword_matcher.py` output (`matched_keywords`, `missing_keywords`, summary). Returns fit band, counts, skill groups and the plain-language summary. **Never** returns recruiter notes, rejection reasons, ranks or cost data. |
| B7 | **Transferable skills** | A related-skill inference step (vocabulary mapping first, LLM only if needed, within the existing cascade cost limits). Optional for the first release; the UI hides the group when it is empty. |
| B8 | **Notifications** | In-app and email (application viewed, interview invite, new strong matches as a weekly digest). Unsubscribe per type. |
| B9 | **Data export and account deletion** | Export as JSON + the original CVs; deletion removes profile, CVs and applications, and anonymises stage history kept by employers. Needed for GDPR-style obligations. |

**UI order:** welcome onboarding → profile and skills → CVs → jobs for you and the role page with Why this fits you → apply → applications → privacy settings → home.

**Exit criteria:** the candidate keyboard path (BLUEPRINT §8) works end to end; a review of every candidate-facing string finds no "rejected", score-only display or internal term; privacy settings, export and deletion all work; a legal / privacy review is signed off.

## Phase 5: Hardening (continuous, plus a final pass)

- **Accessibility:** axe in CI on every route; manual NVDA + Firefox and VoiceOver + Safari passes on both keyboard paths; the WCAG 2.2 checklist in BLUEPRINT §8.
- **Responsive QA:** 360, 390, 768, 1024 and 1440 px, both themes, 200 % zoom, landscape phone.
- **Performance:** the main bundle is over 500 kB today. Split routes (the marketing, recruiter and candidate areas load separately), load recharts lazily on Insights only, subset fonts (target ≤ 90 kB of fonts total), and keep LCP under 2.5 s on mobile.
- **Visual regression:** screenshot tests of the component gallery and 12 key screens, in light and dark.

---

## Risks

| Risk | Mitigation |
|---|---|
| Name extraction (B1) is unreliable on unusual CVs | Confidence threshold; "Add name" inline edit for recruiters; filename shown as a caption fallback |
| Hiding cost data upsets admins who relied on it | It moves to Scoring & usage, not away; announce the change in-app |
| Candidate portal scope grows | Ship the Phase 4 UI order in slices; each slice is usable alone (profile-only is already valuable) |
| Coral primary is overused and loses impact | The one-primary-per-view rule, checked in design review |
| Fit labels are seen as hiding the "real" score | Recruiters always see the number in caption; candidates can open "How we worked this out" |
| Plain-language AI summaries overstate fit | The summary prompt must cite counts from deterministic matching; no claim without evidence |

## Open decisions

1. Radix UI or React Aria for accessible primitives (Phase 1).
2. Fit band thresholds (80 / 65 / 45 proposed), to be confirmed against real score distributions.
3. Whether board view ships in Phase 2 or follows later.
4. Storybook or an in-app dev gallery.
5. Whether recruiter-uploaded candidates can later be invited to claim a profile (affects B5 and consent).

## How we'll know it worked

- **Recruiters:** time from opening a role to the first stage decision; share of strong fits reviewed within 48 h; fewer support questions about scores.
- **Candidates:** onboarding completion rate; share who edit extracted skills (a sign that they trust and use the transparency); apply-through rate from a match.
- **Quality:** zero axe violations; contrast pairs limited to the §2.3 table; no internal terms in user-facing copy (checked by a grep in CI for "tier", "cache", "LLM", "token", "rejected" in candidate routes).
