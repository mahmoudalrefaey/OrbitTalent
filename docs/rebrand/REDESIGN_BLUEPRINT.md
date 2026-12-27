# OrbitTalent Redesign Blueprint

**Direction B: Human-Centered** · Planning draft · December 2026

How the brand ([BRAND_IDENTITY.md](BRAND_IDENTITY.md)) and the system ([DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)) apply to the actual product. It covers both sides of OrbitTalent: the **recruiter app** that exists today and the **candidate portal** that doesn't exist yet. [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) says in what order to build them.

---

## 1. Where we're starting from

An audit of the current frontend (`frontend/src`) found a capable product that talks like its own infrastructure. The problems below are what this redesign sets out to fix.

| # | Finding | Where | Principle broken |
|---|---|---|---|
| A1 | Candidates are identified by **filename** ("amira_cv_final.pdf"). The API has no name field. | `CandidatesDashboard.tsx`, `CandidateDetail.tsx`, `CandidateOut` in `backend/app/schemas.py` | People over metrics |
| A2 | **Cost and pipeline internals are shown to recruiters**: tier badges ("T2 · cheap"), per-candidate USD cost, "cached" badges, "Cache hit rate", "LLM cost", "Cascade tier distribution". | `common.tsx` (`TierBadge`), `CandidateDetail.tsx`, `CandidatesDashboard.tsx`, `JobOverview.tsx`, `Analytics.tsx` | Technical only when necessary |
| A3 | **8 tabs** in the job workspace (Overview, Candidates, Analytics, Skill Gaps, Interviews, Rejected, Automation, Settings). Three of them are filtered views of the same list. | `job-layout.tsx` | Clarity over complexity |
| A4 | **Dashboards full of tiles**: 4 on Dashboard, 8 on Job Overview, 6 charts on Analytics, plus a separate Skill Gaps page with a treemap. | `Dashboard.tsx`, `JobOverview.tsx`, `Analytics.tsx`, `SkillGaps.tsx` | People over metrics |
| A5 | **Raw errors and configuration leak into the UI**: `Error: {c.error}`, and an "AI scoring is disabled" notice naming the env var `LLM_API_KEY`. | `CandidateDetail.tsx`, `JobsList.tsx` | Meaningful feedback |
| A6 | **Rank numbers in circles** (1, 2, 3…) beside each candidate turn people into a leaderboard. | `CandidatesDashboard.tsx` | Never reduced to a score |
| A7 | **"Rejected" is used everywhere**, in a tab, stat tiles and automation examples ("e.g. Reject low scorers"). | `Rejected.tsx`, `Dashboard.tsx`, `Automation.tsx` | Human first |
| A8 | **Dead links**: Terms and Privacy on sign-up are buttons that just say "Coming soon". | `SignUp.tsx` | No fake functionality |
| A9 | Marketing leads with **"Cost-optimized AI"** and **"Per-tenant isolation"**. | `Landing.tsx` | Human first, technical second |
| A10 | `.glass` blur surfaces, an indigo primary unrelated to the logo, and Inter everywhere. | `styles.css`, `tailwind.config.js` | Own identity |

What already works and should be kept: the onboarding wizard's shape (create a role, then criteria, then upload, then done), sign-up in two steps with a clear "Step 1 of 2", matched and missing keywords on the candidate page, bulk actions, side-by-side comparison, and good existing ARIA labelling on icon buttons.

## 2. The seven principles, made specific

| Principle | In OrbitTalent this means |
|---|---|
| **Clarity over complexity** | Job workspace drops from 8 tabs to 4. Each screen answers one question ("Who should I look at next?"). |
| **People over metrics** | Names, faces (initials) and stories come first; numbers support them. Dashboards become a short list of things to do. |
| **Guidance over instructions** | The product suggests the next step after every action ("3 strong fits are waiting. Review them"), instead of help text explaining how features work. |
| **Meaningful feedback** | Every action gets a human confirmation and, where possible, Undo. AI work shows progress in plain steps. |
| **Transparency over unexplained AI** | Every fit label shows its reasons. Candidates can correct extracted skills. Recruiters can see "How we worked this out". |
| **Accessibility over gimmicks** | No motion, colour or gesture is the only way to understand or do something. |
| **Consistency over creativity** | One card, one chip, one empty-state pattern across both sides of the product. |

## 3. Information architecture

### 3.1 Recruiter app (redesign of what exists)

```
/app                     Today          ← was Dashboard
/app/roles               Roles          ← was Jobs
/app/roles/:id           Role workspace (4 tabs, was 8)
   ├─ People              ← Candidates + Interviews + Rejected (as stage views)
   ├─ Insights            ← Analytics + Skill Gaps + Overview stats
   ├─ Automation          ← unchanged scope, friendlier rules
   └─ Role details        ← Settings / criteria
/app/roles/:id/people/:candidateId   Candidate profile
/app/people              Search across all roles   ← was Search
/app/compare             Compare (opened from a selection, not from the nav)
/app/settings            Settings (+ admin-only "Scoring & usage")
```

- **"Roles" instead of "Jobs".** "Role" is how hiring teams talk ("the frontend role"), and it frees "job" for the candidate side ("jobs you might like"). URLs keep redirects from `/app/jobs/*`.
- **Interviews and Not moving forward** become stage views inside **People** (segmented control: *All · New · Shortlisted · Interviewing · Offer · Hired · Not moving forward*), with counts.
- **Scoring & usage** (tier, cost and cache data) moves to an admin-only settings page. The data is kept, but it's no longer in the recruiter's way.

### 3.2 Candidate portal (new)

```
/welcome                 Onboarding (3 steps)
/me                      Home: next steps, new matches, application updates
/me/profile              Profile: about, experience, skills (editable)
/me/cvs                  CVs: upload, versions, which one is default
/me/jobs                 Jobs for you (matched opportunities)
/me/jobs/:id             Role page with "Why this fits you"
/me/applications         Applications and their status
/me/settings             Privacy, data export, delete account, notifications
```

Recruiters and candidates have separate account types and separate navigation. Someone who is both (an in-house recruiter job-hunting) switches with an account switcher; the two sides never mix.

## 4. Recruiter experience

### 4.1 Today (replaces Dashboard)

**Question it answers:** "What needs me right now?"

- Greeting with the date ("Good morning, Sara"), then **a short to-do list** of up to 5 items, each a sentence with one action: "6 new strong fits for *Senior Frontend Engineer*. Review", "2 interviews tomorrow", "3 CVs couldn't be read. Fix".
- **Your open roles**: job cards (DESIGN_SYSTEM §10.2), at most 6, with "See all roles".
- **One** insight line per role with something worth knowing ("Kubernetes is the most common gap. Consider making it a nice-to-have").
- Removed: the four stat tiles (Active jobs / Candidates / Hired / Rejected).
- **First-use empty:** "Let's set up your first role. It takes about two minutes." with *Create a role*.
- **All-done empty:** "You're all caught up. New candidates will appear here."

### 4.2 Roles list (was `JobsList.tsx`)

Job cards in a single column on mobile and two columns at `lg` and up. A filter by status (Open / Paused / Closed) and a search field. "Create a role" is the page's primary button. The "AI scoring is disabled / `LLM_API_KEY`" banner is replaced by an admin-only inline alert: "Automatic matching is off. An admin can turn it on in Settings." Non-admins never see configuration.

### 4.3 Create a role (was `JobSetup.tsx` + onboarding steps 1–2)

A single 720 px column in three short sections with a sticky progress line:

1. **The role:** title, team, location, work mode. Paste or upload a description.
2. **What matters:** extracted criteria shown as editable chips in *Must-have* and *Nice-to-have* groups, with "We found these in the description. Adjust anything that's off." Each chip can be dragged between groups, or moved with a menu.
3. **Review:** a plain-English summary of what OrbitTalent will look for ("We'll prioritise people with React and TypeScript, and value AWS experience").

The primary button reads *Open role*. Afterwards: a toast, then the empty People tab prompting the CV upload.

### 4.4 Adding candidates (upload)

- The drop zone (DESIGN_SYSTEM §8.2) inside the People tab's empty state, and an *Add candidates* button in the header afterwards.
- A per-file row with plain progress steps: *Reading the CV → Finding skills → Comparing with the role*. Each candidate appears in the list as soon as they're ready; nobody waits for the whole batch.
- Finished: "All 12 CVs are in. 3 look like strong fits." with *Review strong fits*.
- Partly failed: an inline alert, "2 files couldn't be read. They may be scanned images.", with *See which ones*. Each failed row shows the reason and *Try another file*.
- The 2-second polling stays as is technically, but the UI only announces changes in a polite live region ("4 more ready").

### 4.5 People tab (was `CandidatesDashboard.tsx` + `Interviews.tsx` + `Rejected.tsx`)

**Question it answers:** "Who should I look at next?"

- **Header:** the stage segmented control with counts, search, up to 4 filter chips ("Strong or good fit", "Has must-haves", "New", "Location"), and a sort control (*Best fit*, *Newest*, *Name*).
- **List view (default):** candidate cards (DESIGN_SYSTEM §10.1) showing name, headline, fit ring with label, top 3 matched skills, stage badge. No rank numbers, costs or tier badges.
- **Board view (toggle, ≥1024 px):** stage columns; drag cards between them, or use each card's *Move to…* menu (the keyboard and screen-reader route).
- **Bulk selection:** checkbox on each card; a sticky bottom bar (keeping today's `bulk-action-bar.tsx` behaviour) offering *Move to…*, *Compare (2–4)*, *Export*, *Not moving forward…*.
- **Not moving forward** asks for a reason (the existing `rejection_reason`) in a small dialog, with a note: "This is for your team only. Candidates never see this reason." Undo is available for 10 s.
- **Mobile:** list only; filters in a bottom sheet; bulk bar above the tab bar.
- **Empty (stage view):** "No one in Interviewing yet. Shortlist people you'd like to meet, and they'll appear here when you schedule a chat."

### 4.6 Candidate profile (was `CandidateDetail.tsx`)

**Question it answers:** "Is this person worth a conversation, and why?"

Layout at ≥1024 px: a two-column page. On mobile everything stacks in the same order.

1. **Profile header** (DESIGN_SYSTEM §10.3): name, headline, location, contact, stage control, 120 px fit ring.
2. **Why this fit** (§9.4): a one-sentence summary, then *What lines up / Skills to build / Related experience*, then "How we worked this out".
3. **Experience and education**, extracted and laid out as a readable timeline.
4. **Side column:** stage history (from the existing stage events) as a vertical timeline with who made each change and why; team notes; *Compare with…*; and the original CV as a download and an inline preview.
5. **Extracted CV text** moves into "View original CV" instead of being a card on the page.
6. **Admin only:** "Scoring details" disclosure with tier, model, cost and cache, i.e. everything `TierBadge` showed.
7. **Errors:** if scoring failed, an inline alert in plain language with *Retry*, and the raw error under "Technical details" for admins.

### 4.7 Compare (was `Compare.tsx`)

Opened from a selection of 2–4 people. Columns per person, rows grouped as *Fit summary*, *Must-haves* (✓ / not found, each with a word, never a red ✕), *Nice-to-haves*, *Experience*, *Notes*. On mobile it becomes a swipeable carousel with a pinned row header and a "1 of 3" indicator, plus *Previous / Next* buttons for non-swipe users. A primary action per column: *Move to Interviewing*.

### 4.8 Insights tab (was `Analytics.tsx` + `SkillGaps.tsx` + Overview tiles)

**Question it answers:** "Is this role attracting the right people, and what should I change?"

- **Three** items in order: (1) a hiring funnel with conversion between stages, (2) **skill gaps** as a ranked bar list with plain advice ("41 % of candidates don't list Kubernetes. If it's trainable, consider moving it to nice-to-have."), (3) fit distribution as a simple histogram labelled by fit band, not raw score buckets.
- Each chart has a one-sentence takeaway above it and a "View as table" toggle (for accessibility and for export).
- Removed or moved: the treemap, "Avg ATS %", "Est. total cost", "Cache hit rate", "Cascade tier distribution" (cost data goes to the admin Scoring & usage page). "Candidates by country" moves into the People tab's location filter.

### 4.9 Automation (was `Automation.tsx`)

Rules read as sentences, built from dropdowns: "**When** a candidate is a **Strong fit** **and** has **all must-haves**, **move them to** **Shortlisted**." The default examples are kind: *"Shortlist strong fits"*, *"Flag CVs we couldn't read"*. A rule that moves people to *Not moving forward* shows a caution: "Automatic decisions about people deserve a second look. We'll list who this affects before it runs." Running all rules first shows a **preview** ("This will move 7 people. Review"), then confirms.

### 4.10 Search across roles (was `Search.tsx`)

The same filter bar pattern as People, plus a role filter. Labels change from data to plain language: "Min score" becomes a fit-band filter, "Min experience (yrs)" becomes "At least … years of experience". Results are candidate cards grouped by role.

### 4.11 Sign-in, sign-up and onboarding

- **Sign-in / sign-up:** a centred 440 px card on the canvas with the stacked logo. Keep the two steps of sign-up ("Create your account" → "Tell us a bit about you"). Social sign-in buttons appear only when they work. **Terms and Privacy must be real pages** before launch (A8), not dead buttons.
- **Recruiter onboarding** (`Onboarding.tsx`): keep the 4 steps, restyled into the 720 px column with an illustration per step. The final step gets a single sunflower check moment ("Your first role is live") instead of confetti, and leads straight to *Review your candidates*.
- **Account type choice** at sign-up becomes the first fork once the candidate portal exists: "I'm hiring" / "I'm looking for my next role".

## 5. Candidate experience (new)

**Rule for every candidate screen:** a candidate should leave each screen knowing more about their own potential than when they arrived, and knowing exactly what to do next. They are never shown a bare number, a rank, or the word "rejected".

### 5.1 Welcome onboarding (`/welcome`, 3 steps, skippable after step 1)

1. **"Let's start with your CV."** A drop zone, plus "No CV handy? Build your profile step by step instead." While reading: "Reading your CV… finding your skills…".
2. **"Here's what we found. Does this look right?"** Name, headline, experience timeline and skills, all pre-filled and editable in place. Skills appear as chips with "Remove" and "Add a skill". A lavender note: "We read this from your CV. You're always in control of what's on your profile."
3. **"What are you looking for?"** Role types, locations, work mode, availability, as chips, all optional. Finish: "You're set. We found 8 roles that fit your skills." → *See your matches*.

Progress shows as "Step 2 of 3" with a text label (not dots alone). Every step saves as you go, so leaving and returning resumes where you were.

### 5.2 Home (`/me`)

- "Welcome back, Amira." and **one** suggested next step, chosen in priority order: finish the profile ("Add your experience to get better matches. About 3 minutes") → review new matches → respond to an application update.
- **New matches** (up to 3 opportunity cards, §10.4) with "See all".
- **Your applications**: compact rows with plain status ("Under review", "Interview invite", "Role filled").
- **Profile strength** shown as a short checklist, not a percentage ("✓ CV · ✓ Skills · Add your preferred locations").

### 5.3 Profile and skills (`/me/profile`)

- Sections: About · Experience · Education · Skills · Preferences. Each has an edit control that opens inline editing (not a separate page). Saves show "Saved" in the section header for 3 s.
- **Skills** are grouped *Strong* (from multiple roles), *Recent* and *Mentioned*, each with "Why is this here?" showing the CV line it came from. This is where transparency becomes something the candidate can see and check.
- "Something missing? Add a skill" with typeahead from the skill vocabulary.

### 5.4 CVs (`/me/cvs`)

A list of uploaded CVs with name, upload date and a "Default" badge. Actions: *Set as default*, *Replace*, *Download*, *Delete*. Uploading a new version asks "Update your profile with what's new in this CV?" and shows a diff of added skills to approve.

### 5.5 Jobs for you and the role page (`/me/jobs`, `/me/jobs/:id`)

- **List:** opportunity cards sorted by fit, with filters for work mode, location, and "Strong or good fit only". The empty state: "No close matches right now. Adding your preferred locations usually helps." with *Update preferences*.
- **Role page:** the description, then a **"Why this fits you"** panel: the fit label, "You bring 7 of the 9 skills they list as essential", the three skill groups (*What lines up*, *Skills to build*, *Related experience*), and **one concrete suggestion** ("Kubernetes appears in 40 % of roles like this. Here's a free official intro course."). The suggestion comes from data we can back up, or it is left out. The number sits behind "How we worked this out".
- **Apply:** confirms which CV and profile will be shared, then "Application sent. We'll let you know when Northwind views it. Usually within a week." → *Back to your matches*.

### 5.6 Applications (`/me/applications`)

A timeline per application with human statuses: *Sent → Viewed → Interview invite → Offer* or *Role filled*. "Role filled" (the candidate-facing version of "Not moving forward") is shown gently, with 3 similar roles underneath. Recruiter rejection reasons are **never** shown to candidates.

### 5.7 Privacy and control (`/me/settings`)

Plain-language data use ("Recruiters see your profile only for roles you apply to"), notification preferences, **Download my data**, and **Delete my account** (with a confirm that names what will be removed). These are requirements, not extras: candidates are trusting us with their careers.

## 6. Cross-cutting states

| State | Pattern (DESIGN_SYSTEM ref) | Recruiter copy | Candidate copy |
|---|---|---|---|
| First-use empty | §11.3 illustration + one action | "Let's set up your first role." | "Let's start with your CV." |
| No results | §11.3, *Clear filters* | "No one matches all these filters. Try removing one." | "No roles match these filters yet." |
| All done | §11.3, sunflower check | "You're all caught up." | "You're up to date. We'll email you when something new fits." |
| Loading data | §11.4 skeletons | — | — |
| AI working | §11.4 step progress | "Comparing 12 CVs with the role…" | "Reading your CV… finding your skills…" |
| Success | §11.1 toast + Undo | "Moved Amira to Interviewing. Undo" | "Profile saved." |
| Error, recoverable | §11.2 inline alert + retry | "We couldn't read *cv.pdf*. Try a text-based PDF or Word file." | Same |
| Error, page | Full-state with retry | "This role didn't load. Check your connection and try again." | Same |
| Offline | Top banner | "You're offline. We'll sync your changes when you're back." | Same |
| Destructive confirm | §8.6 dialog | "Delete *Frontend Engineer* and its 48 candidates? This can't be undone." | "Delete your account? Your profile, CVs and applications will be removed." |
| 404 | Illustration (keep "Lost in orbit") | "This page drifted out of orbit." + *Go to Today* | + *Go home* |
| Notifications | In-app bell list + email digest | "6 new strong fits for *Frontend Engineer*" | "Northwind viewed your application" |

## 7. Responsive plan

| Screen | ≥1024 | 768–1023 | <768 |
|---|---|---|---|
| App shell | Sidebar | Top bar + collapsible rail | Top bar + bottom tab bar (Today · Roles · People · Search · More) |
| People | List or board, filters inline | List, filters inline | List, filters in a sheet, bulk bar above the tabs |
| Candidate profile | Two columns | One column, side column after "Why this fit" | One column, sticky compact header with stage control |
| Compare | Columns | Columns, scroll inside the container | Carousel with Previous / Next |
| Insights | Charts stacked, full width | Same | Same, "View as table" defaults open below 400 px |
| Create a role / onboarding | 720 px column | Same | Full width, sticky bottom primary button |
| Candidate home & jobs | Two columns (matches + applications) | One column | One column, bottom tabs (Home · Jobs · Applications · Profile) |

Rules: no sideways page scroll at 360 px; touch targets of 44 px; inputs at 16 px or larger on mobile so iOS doesn't zoom; sticky bottom actions respect `env(safe-area-inset-bottom)`; long names wrap, never truncate on profile headers (truncation with a tooltip is allowed only inside list cards).

## 8. Accessibility plan

**Keyboard paths that must work end to end:** sign up → create a role → upload CVs → filter People → open a profile → change stage → compare → bulk move. For candidates: upload a CV → correct skills → find a job → apply.

**Focus management:** route changes move focus to the page `h1`; dialogs trap and restore focus; inline edits return focus to their edit button after Save or Cancel; toasts never take focus.

**WCAG 2.2 AA checks to include in QA:**

- 1.4.3 / 1.4.11 contrast, using the table in DESIGN_SYSTEM §2.3 only
- 1.4.10 reflow at 320 px; 1.4.12 text spacing
- 2.1.1 keyboard for every action, including board drag (menu alternative)
- 2.4.3 focus order; 2.4.7 focus visible; **2.4.11 focus not obscured** by sticky headers or bulk bars
- **2.5.7 dragging movements** has a single-pointer alternative
- **2.5.8 target size** of at least 24 px everywhere (44 px on our primary controls)
- 3.3.1 / 3.3.3 error identification with suggestions; **3.3.7 redundant entry** (CV data pre-fills the profile)
- **3.3.8 accessible authentication**: allow paste and password managers, no cognitive puzzles
- 4.1.2 name/role/value on custom controls (fit ring, chips, segmented control); 4.1.3 status messages via live regions

**Testing:** axe in CI on every page, a manual NVDA + Firefox and VoiceOver + Safari pass on the key paths, and a keyboard-only pass each phase.
