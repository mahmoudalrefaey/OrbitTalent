# Orbit Talent Design System

**Direction B: Human-Centered** · Implemented in `frontend/` · December 2026

The design tokens and components the frontend is built on. Code comments cite its sections (for example `DESIGN_SYSTEM §9`). The planning docs it came from (brand identity, blueprint, roadmap) are in git history.

**How it fits the current code.** The frontend already uses HSL CSS variables in `frontend/src/styles.css`, read by `frontend/tailwind.config.js`, with `darkMode: "class"` and the shadcn-style names (`--primary`, `--muted`, `--ring`, …). This system keeps that layout. Phase 0 of the roadmap swaps the **values**, adds a few new variables (`--info`, `--link`, `--sage`, `--lavender`, `--sunflower`, elevation, motion) and leaves the component APIs alone.

**Contents:** 1 Principles · 2 Colour · 3 Typography · 4 Spacing & layout · 5 Radius · 6 Elevation · 7 Motion · 8 Core components · 9 Match visualisation · 10 Recruiter & candidate components · 11 Feedback & states · 12 Accessibility rules

---

## 1. Principles

1. **One primary action per view.** Coral is how we say "this is the next step". If two things are coral, neither is.
2. **Warm canvas, white surfaces, flat by default.** Elevation means something: it lifts, overlays or floats. Cards don't sit inside cards.
3. **Text before ornament.** If a label and an icon would say the same thing, keep the label.
4. **Never colour alone.** Every status pairs a colour with an icon and a word.
5. **Same component, same behaviour.** A chip, a card or a toast looks and acts the same on recruiter and candidate screens.

## 2. Colour

### 2.1 Brand scales

**Ember (primary, from the logo core)**

| 50 | 100 | 200 | 300 | 400 | **500** | 600 | 700 | 800 | 900 |
|---|---|---|---|---|---|---|---|---|---|
| `#FFF1EC` | `#FFDCD0` | `#FFC0AC` | `#FFAA92` | `#FF8A6D` | **`#FF6B4A`** | `#D9502F` | `#B93D22` | `#94301B` | `#6B2213` |

- **500** is the logo coral and the primary button fill (always with ink text).
- **600** is for graphics on white (ring arcs, icons, chart marks): 4.09:1.
- **700** is for coral *text*: links, selected tab labels. **800** is text on a 50 tint.
- Two action-state tokens sit between 500 and 600: **hover `#F25F3E`** and **pressed `#E85A3A`**.

**Ink (text, from the logo navy):** `ink-900 #17153B` headings and primary text · `ink-700 #2E2B45` body · `ink-500 #625E75` muted · `ink-400 #8A8597` subtle (meta and disabled only; 3.57:1, never for sentences).

**Paper (warm neutrals):** `paper-0 #FFFFFF` surface · `paper-50 #FBF8F4` canvas · `paper-100 #F4EFE8` sunken · `paper-200 #E7E0D6` border · `paper-300 #D6CEC2` divider (strong) · `paper-500 #8F887C` input border.

**Accents**

| Accent | 50 (tint) | Main (graphic) | Text | Meaning |
|---|---|---|---|---|
| Sage | `#ECF5F1` | `#3F8F7A` | `#2C6B5A` | Growth, matched skills, positive progress |
| Lavender | `#F1F0FB` | `#8E86D9` (focus ring `#6A61C7`) | `#4D45A3` | AI insight, focus, "how we worked this out" |
| Sunflower | `#FFF7E6` | `#F2B84B` | `#7A5200` | Celebration, "new", highlights. Rare. |

**Status (soft, never alarming)**

| | Text / icon | Tint background | Dark mode |
|---|---|---|---|
| Success | `#2B7454` | `#EAF5EF` | `#6FCB9B` |
| Warning | `#8F5300` | `#FFF4E0` | `#F2B84B` |
| Error | `#B83333` | `#FDEDED` | `#F08A8A` |
| Info | `#3D5FA8` | `#EDF2FB` | `#8EAEF0` |

Sage and Success are both greens on purpose but mean different things. **Sage** describes *a person* ("has this skill"). **Success** confirms *a system action* ("saved"). Don't swap them.

### 2.2 Semantic tokens (mapped to existing CSS variables)

Values are given as HEX and as the HSL channels `styles.css` expects.

| Variable | Light | HSL | Dark | HSL |
|---|---|---|---|---|
| `--background` | `#FBF8F4` | `34 47% 97%` | `#16141F` | `251 22% 10%` |
| `--foreground` | `#17153B` | `243 48% 16%` | `#F3EFEA` | `33 27% 94%` |
| `--card` | `#FFFFFF` | `0 0% 100%` | `#1F1C2B` | `252 21% 14%` |
| `--primary` | `#FF6B4A` | `11 100% 65%` | `#FF8A6D` | `12 100% 71%` |
| `--primary-foreground` | `#17153B` | `243 48% 16%` | `#16141F` | `251 22% 10%` |
| `--secondary` / `--muted` | `#F4EFE8` | `35 35% 93%` | `#282436` | `253 20% 18%` |
| `--secondary-foreground` | `#2E2B45` | `247 23% 22%` | `#F3EFEA` | `33 27% 94%` |
| `--muted-foreground` | `#625E75` | `250 11% 41%` | `#ABA5B8` | `259 12% 68%` |
| `--accent` | `#F1F0FB` | `245 58% 96%` | `#2E2A45` | `249 24% 22%` |
| `--accent-foreground` | `#4D45A3` | `245 41% 45%` | `#B4AEEB` | `246 60% 80%` |
| `--border` | `#E7E0D6` | `35 26% 87%` | `#34304A` | `249 21% 24%` |
| `--input` | `#8F887C` | `38 8% 52%` | `#6E6880` | `255 10% 45%` |
| `--ring` | `#6A61C7` | `245 48% 58%` | `#B4AEEB` | `246 60% 80%` |
| `--success` | `#2B7454` | `154 46% 31%` | `#6FCB9B` | `149 47% 62%` |
| `--warning` | `#8F5300` | `35 100% 28%` | `#F2B84B` | `39 87% 62%` |
| `--danger` | `#B83333` | `0 57% 46%` | `#F08A8A` | `0 77% 74%` |
| `--info` *(new)* | `#3D5FA8` | `221 47% 45%` | `#8EAEF0` | `220 77% 75%` |
| `--link` *(new)* | `#B93D22` | `11 69% 43%` | `#FF8A6D` | `12 100% 71%` |

Two deliberate changes from today: `--accent` stops being a copy of `--primary` and becomes the lavender "insight" tint, and `--input` becomes darker than `--border` so field outlines reach 3:1 (WCAG 1.4.11).

The **focus ring** always has a 2 px gap in the background colour, then a 2 px ring in `--ring`. Because of the gap, it is measured against the canvas (4.78:1 light, 8.83:1 dark), which works on coral buttons too.

### 2.3 Contrast, checked

Every pair the system allows, measured with the WCAG 2.x relative-luminance formula. Text needs 4.5:1; UI parts, graphics and large text need 3:1.

| Mode | Pair | Colours | Ratio | Needs | |
|---|---|---|---|---|---|
| Light | text.primary on canvas | `#17153B` / `#FBF8F4` | 16.44:1 | 4.5 | Pass |
| Light | text.body on canvas | `#2E2B45` / `#FBF8F4` | 12.82:1 | 4.5 | Pass |
| Light | text.muted on canvas | `#625E75` / `#FBF8F4` | 5.87:1 | 4.5 | Pass |
| Light | text.muted on sunken | `#625E75` / `#F4EFE8` | 5.44:1 | 4.5 | Pass |
| Light | text.muted on surface | `#625E75` / `#FFFFFF` | 6.22:1 | 4.5 | Pass |
| Light | ink on primary button | `#17153B` / `#FF6B4A` | 6.18:1 | 4.5 | Pass |
| Light | ink on primary hover | `#17153B` / `#F25F3E` | 5.37:1 | 4.5 | Pass |
| Light | ink on primary pressed | `#17153B` / `#E85A3A` | 4.93:1 | 4.5 | Pass |
| Light | link on canvas | `#B93D22` / `#FBF8F4` | 5.28:1 | 4.5 | Pass |
| Light | link on surface | `#B93D22` / `#FFFFFF` | 5.59:1 | 4.5 | Pass |
| Light | link on sunken | `#B93D22` / `#F4EFE8` | 4.89:1 | 4.5 | Pass |
| Light | ember-800 on ember-50 | `#94301B` / `#FFF1EC` | 7.06:1 | 4.5 | Pass |
| Light | sage chip (matched) | `#2C6B5A` / `#ECF5F1` | 5.63:1 | 4.5 | Pass |
| Light | lavender chip (insight) | `#4D45A3` / `#F1F0FB` | 6.90:1 | 4.5 | Pass |
| Light | sunflower chip | `#7A5200` / `#FFF7E6` | 6.49:1 | 4.5 | Pass |
| Light | ink on sunflower-400 | `#17153B` / `#F2B84B` | 9.72:1 | 4.5 | Pass |
| Light | success on tint | `#2B7454` / `#EAF5EF` | 5.04:1 | 4.5 | Pass |
| Light | warning on tint | `#8F5300` / `#FFF4E0` | 5.66:1 | 4.5 | Pass |
| Light | error on tint | `#B83333` / `#FDEDED` | 5.20:1 | 4.5 | Pass |
| Light | info on tint | `#3D5FA8` / `#EDF2FB` | 5.50:1 | 4.5 | Pass |
| Light | focus ring vs canvas | `#6A61C7` / `#FBF8F4` | 4.78:1 | 3.0 | Pass |
| Light | input border vs surface | `#8F887C` / `#FFFFFF` | 3.51:1 | 3.0 | Pass |
| Light | ember-600 graphic vs surface | `#D9502F` / `#FFFFFF` | 4.09:1 | 3.0 | Pass |
| Light | sage-600 graphic vs surface | `#3F8F7A` / `#FFFFFF` | 3.87:1 | 3.0 | Pass |
| Light | lavender-500 graphic vs surface | `#8E86D9` / `#FFFFFF` | 3.20:1 | 3.0 | Pass |
| Light | ink-400 subtle vs surface | `#8A8597` / `#FFFFFF` | 3.57:1 | 3.0 | Pass (meta only) |
| Dark | text on canvas | `#F3EFEA` / `#16141F` | 15.90:1 | 4.5 | Pass |
| Dark | muted on canvas | `#ABA5B8` / `#16141F` | 7.63:1 | 4.5 | Pass |
| Dark | muted on surface | `#ABA5B8` / `#1F1C2B` | 6.99:1 | 4.5 | Pass |
| Dark | muted on sunken | `#ABA5B8` / `#282436` | 6.31:1 | 4.5 | Pass |
| Dark | canvas text on primary | `#16141F` / `#FF8A6D` | 7.89:1 | 4.5 | Pass |
| Dark | canvas text on primary hover | `#16141F` / `#FFAA92` | 9.89:1 | 4.5 | Pass |
| Dark | link on surface | `#FF8A6D` / `#1F1C2B` | 7.23:1 | 4.5 | Pass |
| Dark | sage-400 on surface | `#6CC0A8` / `#1F1C2B` | 7.74:1 | 4.5 | Pass |
| Dark | lavender-300 on surface | `#B4AEEB` / `#1F1C2B` | 8.10:1 | 4.5 | Pass |
| Dark | lavender-300 on accent | `#B4AEEB` / `#2E2A45` | 6.65:1 | 4.5 | Pass |
| Dark | success on surface | `#6FCB9B` / `#1F1C2B` | 8.49:1 | 4.5 | Pass |
| Dark | warning on surface | `#F2B84B` / `#1F1C2B` | 9.32:1 | 4.5 | Pass |
| Dark | error on surface | `#F08A8A` / `#1F1C2B` | 6.91:1 | 4.5 | Pass |
| Dark | info on surface | `#8EAEF0` / `#1F1C2B` | 7.51:1 | 4.5 | Pass |
| Dark | focus ring vs canvas | `#B4AEEB` / `#16141F` | 8.83:1 | 3.0 | Pass |
| Dark | input border vs surface | `#6E6880` / `#1F1C2B` | 3.14:1 | 3.0 | Pass |

**Combinations that are not allowed** (they fail):

- White text on any ember shade below 700. White on `#D9502F` is 4.09:1 and on `#FF6B4A` is 2.82:1.
- `#FF6B4A` as the *only* indicator of state on white (2.82:1). Use ember-600 for meaningful graphics; 500 is fine for fills that carry a text label.
- `ink-400` for any sentence or label a user must read.
- The dark-mode `--border` (`#34304A`, 1.32:1) for anything that must be seen to be used. It is for dividers only; inputs use `--input`.

## 3. Typography

| Family | Role | Weights | Fallback |
|---|---|---|---|
| **Bricolage Grotesque** (variable, SIL OFL) | Display and headings | 600 (700 for the marketing hero only) | `ui-sans-serif, system-ui` |
| **Figtree** (variable, SIL OFL) | UI, body, labels, data | 400, 500, 600 | `ui-sans-serif, system-ui` |

Load both from Google Fonts with `display=swap`, Latin subset only, variable axes (two files). Headings use Bricolage's default optical size, with letter spacing −0.01em at 28 px and above. Numbers in tables, scores and counts use `font-variant-numeric: tabular-nums`.

### 3.1 Scale

Rem-based, rooted at 16 px. Product screens stop at `display-sm`; only marketing pages use the two largest steps.

| Token | Size / line height | Font · weight | Use |
|---|---|---|---|
| `display-lg` | 56 / 60 (40 / 44 below 640 px) | Bricolage 700 | Marketing hero only |
| `display-sm` | 40 / 46 | Bricolage 600 | Marketing sections, onboarding welcome |
| `title-lg` | 28 / 34 | Bricolage 600 | Page title ("Senior Frontend Engineer") |
| `title-md` | 22 / 28 | Bricolage 600 | Section heading, dialog title |
| `title-sm` | 18 / 24 | Figtree 600 | Card title, candidate name in list |
| `body-lg` | 17 / 26 | Figtree 400 | Candidate-facing explanations, onboarding copy |
| `body` | 15 / 22 | Figtree 400 | Default UI text |
| `label` | 14 / 20 | Figtree 500 | Form labels, buttons, tabs, chips |
| `caption` | 13 / 18 | Figtree 400 | Help text, meta, timestamps |
| `overline` | 12 / 16, +0.04em | Figtree 600, sentence case | Rare grouping labels. No ALL CAPS anywhere. |

**Hierarchy rule.** A page has one `title-lg`. A description sits directly under its heading in `body` with `--muted-foreground`, never in a smaller size. Help text under a field uses `caption` and sits above any error message, so the error doesn't replace it.

**Line length.** Readable text blocks are capped at 68 characters (`max-w-[68ch]`). Data tables are not.

## 4. Spacing and layout

**4-point scale:** `0.5`=2 · `1`=4 · `2`=8 · `3`=12 · `4`=16 · `5`=20 · `6`=24 · `8`=32 · `10`=40 · `12`=48 · `16`=64 · `24`=96 px. These match Tailwind's default steps, so no config change is needed.

| Context | Spacing |
|---|---|
| Inside a chip / small control | 4–8 |
| Inside a card | 20 (mobile 16) |
| Between related fields | 16 |
| Between sections on a page | 40 (mobile 32) |
| Page gutter | 16 mobile · 24 tablet · 32 desktop |

**Breakpoints:** `xs` 360 (smallest supported) · `sm` 640 · `md` 768 · `lg` 1024 · `xl` 1280. Content max width is 1200 px for app pages and 720 px for single-column flows (onboarding, profile editing, sign-in).

**App shell:** sidebar 248 px (`lg` and up), collapsible to a 72 px rail of symbols. Below `lg` the sidebar becomes a top bar plus a bottom tab bar (§8.4). Nothing scrolls sideways at 360 px except data tables, which scroll inside their own container with a visible edge shadow.

## 5. Radius

| Token | Value | Use |
|---|---|---|
| `radius-sm` | 6 px | Chips, checkboxes, small badges |
| `radius-md` | 10 px | Buttons, inputs, selects, menu items |
| `radius-lg` | 14 px | Cards, popovers, toasts |
| `radius-xl` | 20 px | Dialogs, onboarding panels, bottom sheets (top corners) |
| `radius-full` | 9999 px | Avatars, match ring, toggles, pill filters |

In `tailwind.config.js`, replace today's `calc(var(--radius) - n)` chain with fixed keys that match these names one to one (`rounded-sm` 6, `rounded-md` 10, `rounded-lg` 14, `rounded-xl` 20), so a token name in this document is the same as its class name. Rounded, but never "bubbly": nothing larger than 20 px except circles.

## 6. Elevation

Shadows are warm-tinted (ink at low opacity), never grey or coloured glows.

| Level | Shadow | Use |
|---|---|---|
| `0` flat | none + 1 px `--border` | Default cards and panels on canvas |
| `1` raised | `0 1px 2px rgb(23 21 59 / .06), 0 2px 6px rgb(23 21 59 / .04)` | Hovered interactive card, sticky headers |
| `2` overlay | `0 4px 12px rgb(23 21 59 / .08), 0 12px 32px rgb(23 21 59 / .08)` | Popovers, dropdowns, toasts |
| `3` modal | `0 8px 24px rgb(23 21 59 / .12), 0 24px 64px rgb(23 21 59 / .14)` + scrim `rgb(23 21 59 / .40)` | Dialogs, sheets |

In dark mode shadows barely show, so elevation becomes a lighter surface: level 1 `#282436`, level 2 and 3 `#2E2A45`, each with a 1 px `#34304A` border.

**Retire** the `.glass` utility (`backdrop-blur-xl`). Blur on every surface costs performance and looks generic. A plain surface with a border reads better.

## 7. Motion

Motion exists to give feedback, show where something came from, or reveal more content. Nothing moves just to decorate.

| Token | Duration | Easing | Use |
|---|---|---|---|
| `motion-quick` | 120 ms | `cubic-bezier(.2,0,0,1)` | Hover, press, toggle, chip select |
| `motion-base` | 200 ms | `cubic-bezier(.2,0,0,1)` | Dropdowns, toasts, tabs, accordion |
| `motion-gentle` | 320 ms | `cubic-bezier(.3,0,0,1)` enter / `cubic-bezier(.4,0,1,1)` exit | Dialogs, sheets, page transitions, match ring fill |

**Allowed:** button press (scale .98), toast slide-in from the bottom edge, dialog fade plus 8 px rise, match ring drawing its arc once on first view, skeleton shimmer, stage changes sliding a card to its new column, the success checkmark drawing itself once.

**Not allowed:** staggered entrance animation on lists of more than 6 items, parallax, scroll-triggered reveals in the product, looping decoration, number counters that tick up, hover lift on non-interactive cards.

**Reduced motion:** with `prefers-reduced-motion: reduce`, every transition becomes an opacity fade of 120 ms or less, the shimmer stops (static skeleton), and the ring appears already filled. framer-motion (already installed) handles this through `useReducedMotion()` in one shared wrapper, replacing the ad-hoc `fade` objects in pages.

### 7.1 Exception: public marketing pages

The home page (`/`), `/job-seekers` and `/hiring-teams` have to win someone's attention, so they may use larger motion than the rules above. The signed-in app may not, and code outside those pages and `components/marketing-layout.tsx` must not import from `components/marketing/`.

**Also allowed there:** the logo's orbit as turning artwork (the logo itself stays still and unaltered), headings that rise into place once, demos that play once when they scroll into view, and a colour flood when moving between the two homes.

**Still required:**
- Everything is readable, and every link works, with no animation at all. With `prefers-reduced-motion: reduce`, pages open in their finished state and the flood is skipped.
- The orbits turn for as long as the page is open, and there is no pause button. This is a product decision (2026-12-29) and a known gap against WCAG 2.2.2, which asks for a way to stop endless movement. The device's reduced-motion setting is the only way to stop it.
- Movement shows something true about the product: a CV being checked, people being sorted, a job and a person as two sides of one match. No parallax, no invented numbers counting up.
- Features that aren't built yet are marked "Coming next", and example people, jobs and scores are labelled as examples.

## 8. Core components

Each spec gives anatomy, variants, states and accessibility. Existing files in `frontend/src/components/ui/` are restyled rather than replaced.

### 8.1 Button (`ui/button.tsx`)

| Variant | Look | Use |
|---|---|---|
| `primary` | Ember-500 fill, ink text, `label` 600 | The one main action on a view |
| `secondary` | Surface fill, 1 px `--input` border, ink text | Alternative actions |
| `ghost` | No fill; `--muted` on hover | Toolbar and inline actions |
| `quiet-danger` | Ghost with `--danger` text | Delete / remove; always confirms |
| `link` | `--link` text, underline on hover and focus | Inline navigation |

- **Sizes:** `sm` 36 px · `md` 44 px (default) · `lg` 52 px. 44 px is the default because it is also the touch-target minimum.
- **States:** hover (`#F25F3E` for primary, `--muted` for others) · pressed (`#E85A3A`, scale .98) · focus (ring) · disabled (50 % opacity, `cursor-not-allowed`, `aria-disabled`) · **loading** (spinner replaces the leading icon, the label changes to the present tense, e.g. "Saving…", width stays fixed, `aria-busy`).
- Icons go before the label at 18 px. Icon-only buttons need an `aria-label` and a tooltip, and are only for well-known actions (close, more, search).
- Labels are verbs that say what happens: "Add candidates", not "Submit".

### 8.2 Inputs and forms (`ui/input.tsx`, `ui/select.tsx`, `ui/switch.tsx`)

- **Anatomy:** label (always visible, `label` style) → optional help text (`caption`, muted) → field (44 px, `radius-md`, 1 px `--input` border, surface fill) → error or success message.
- **States:** default · hover (border ink-700) · focus (ring, border stays) · filled · disabled (sunken fill) · read-only (no border, sunken fill) · error (`--danger` border, error icon and message below, `aria-invalid`, `aria-describedby`).
- **Validation timing:** validate on blur, re-validate on input once an error is showing, never while the user is typing their first attempt. On submit, move focus to an error summary at the top that links to each field.
- **Required fields:** mark the *optional* ones with "(optional)" instead of asterisks on the required ones. Most of our fields are required.
- **Placeholders** show an example format ("e.g. Senior Frontend Engineer"), never the label.
- **Redundant entry (WCAG 3.3.7):** anything we already know (from the CV, the account or an earlier step) is pre-filled and editable, never asked again.
- **Select / combobox:** a native `<select>` for under 7 options. Above that, a searchable combobox built on an accessible primitive (Radix or React Aria; decided in Phase 1).
- **Switch:** only for settings that apply immediately. If a Save button follows, use a checkbox.
- **File drop zone:** a dashed `--input` border at `radius-lg`, an illustration, "Drag CVs here or browse", and accepted types and size limit in caption text. Keyboard users get a real `<button>` that opens the file picker. Per-file progress shows as a row with the name, a progress bar and a cancel button.

### 8.3 Chips and badges (`ui/badge.tsx`)

- **Status badge:** a small tint background, a 14 px icon and a word (e.g. a check + "Shortlisted" on sage tint). Six stage styles map to existing `CandidateStage` values. "Rejected" shows as **"Not moving forward"** in muted neutral, never red.
- **Filter chip:** pill, 36 px tall (44 px touch area), `aria-pressed`. Selected chips get an ink fill with paper text and a check icon.
- **Skill chip:** see §9.3.

### 8.4 Navigation (`components/app-layout.tsx`, `job-layout.tsx`)

- **Sidebar (≥1024 px):** logo, then up to 5 primary destinations with icon and label, then a divider and the account menu at the bottom. Active item: ember-50 fill, ember-800 text, 3 px ember-600 bar on the leading edge. Collapses to a rail with tooltips.
- **Top bar (<1024 px):** symbol logo, page title, search icon and account avatar.
- **Bottom tab bar (<768 px):** 4 destinations plus "More", 64 px tall including the safe-area inset, labels always visible.
- **Tabs (job workspace):** at most 5 tabs (today there are 8; see the blueprint). Underline style with a 2 px ember-600 indicator, `role="tablist"`, arrow-key movement. On mobile the tab bar scrolls sideways with snap and fade edges; it is the only allowed sideways scroll besides tables.
- **Breadcrumb:** shown only at depth 3 or more (Jobs › Senior Frontend Engineer › Amira Haddad).
- **Skip link:** "Skip to content" is the first focusable item on every page.

### 8.5 Cards (`ui/card.tsx`)

Flat (level 0), `radius-lg`, 20 px padding. If the whole card is clickable it gets one real link covering it (using the stretched-link pattern), hover level 1, and a focus ring around the card. **Never nest a bordered card inside another card.** Inside a card, group content with spacing and dividers.

### 8.6 Dialogs and sheets

- Dialog: `radius-xl`, level 3, max width 520 px (720 for comparisons), title in `title-md`, a close button at the top-right, actions at the bottom-right (primary last). Focus moves to the first field, or to the title when there are no fields. Focus is trapped while open and returns to the trigger on close. Esc closes the dialog unless that would lose unsaved input, in which case we ask first.
- Below 640 px dialogs become **bottom sheets** with a drag handle and the same focus behaviour.
- **Confirm destructive actions** by naming the object and the consequence ("Delete *Senior Frontend Engineer* and its 48 candidates?"). The confirm button repeats the verb ("Delete job"), never "OK".

### 8.7 Dropdowns and menus

Level 2, `radius-lg`, 8 px padding, items 40 px tall (44 on touch). Menu-button semantics, arrow keys, typeahead, and Esc returns focus. Destructive items go last, after a divider, in `--danger`.

### 8.8 Search and filters

- **Global search** opens from the top bar or with `/` and `Ctrl/⌘ K`. It shows recent searches and grouped results (People / Roles) and always offers "Search all candidates for '…'".
- **Filter bar:** a search field plus up to 4 visible filter chips plus "More filters", which opens a sheet. Active filters appear as removable chips with a "Clear all" link. Results update live with a polite live-region count ("18 candidates").
- Filter labels describe people, not data columns: "Has React", "Open to remote", "Strong or good fit".

## 9. Match visualisation (the signature component)

Fit is the most sensitive thing Orbit Talent shows. People must never feel reduced to a number. This component exists to show **why**, with the number as supporting detail.

### 9.1 Orbit ring

- An SVG ring split into four arcs with small gaps, echoing the logo. Arc length shows the fit; the track is `paper-200` (dark: `#34304A`). The arc is **ember-600 for every fit level**. We never colour a person red or green.
- A coral core dot sits at the centre at small sizes (≤40 px). At 64 px and up the centre holds the fit label.
- **Sizes:** 32 px (list rows), 64 px (cards), 120 px (profile header).

### 9.2 Fit language

| Band (default thresholds) | Label | Recruiter line | Candidate line |
|---|---|---|---|
| 80–100 | **Strong fit** | "Covers 9 of 11 must-haves" | "You match most of what they're looking for" |
| 65–79 | **Good fit** | "Covers 7 of 11 must-haves" | "A solid match, with a couple of skills to build" |
| 45–64 | **Partial fit** | "Covers 5 of 11 must-haves" | "Some strong overlaps, and some areas to grow" |
| 0–44 | **Early fit** | "Covers 3 of 11 must-haves" | "This one's a stretch today. Here's what would close the gap" |

- **Recruiters** see the label, the one-line reason and the number in muted `caption` ("82").
- **Candidates** see the label and reasons. The number sits behind a "How we worked this out" disclosure that explains the method in plain words.
- Thresholds live in one config so product and backend agree (today's pipeline already produces a 0–100 job-match value).
- **Accessibility:** `role="img"` with `aria-label="Strong fit, 82 out of 100, covers 9 of 11 must-have skills"`. The label is always visible text, never colour or arc alone.

### 9.3 Skill chips

| Type | Look | Icon | Source |
|---|---|---|---|
| **Matched** | Sage tint, sage-700 text | Check | `matched_keywords` (exists today) |
| **To build** (missing) | Surface fill, 1 px dashed `--input` border, ink-700 text | Plus | `missing_keywords` (exists today) |
| **Transferable** | Lavender tint, lavender-700 text | Arrow-right-left | **New.** Needs the backend to infer related skills (see roadmap Phase 4) |
| **Must-have** marker | A small "Must-have" caption before the group | — | Job criteria (exists today) |

Chips are grouped under plain headings: "What lines up", "Skills to build", "Related experience". Each group shows 8 chips, then "+ 5 more" expands the rest in place. Missing skills are **never** shown in red or with an ✕ icon.

### 9.4 "Why this fit" panel

The one-sentence summary in `body-lg` (built from the existing `reasoning` / `summary` fields, rewritten to our voice in the prompt), then the three chip groups, then a lavender-tinted "How we worked this out" disclosure, then **"Something wrong? Correct a skill"**, which lets candidates fix extraction errors and lets recruiters flag them.

## 10. Recruiter and candidate components

### 10.1 Candidate card (recruiter)

Avatar (initials on an ember-100 or sage-50 tint, chosen from the name, never a photo by default) · **name** in `title-sm` (filename only as a fallback, in caption) · current role and location in caption · 32 px orbit ring with label · top 3 matched skill chips · stage badge · overflow menu. The whole card links to the profile. A checkbox at the leading edge supports bulk selection, with a 44 px hit area.

**Removed from the card:** cost in USD, cascade tier badges ("T2 · cheap"), "cached" badges, rank-number circles. These move to an admin-only "Scoring details" disclosure (see blueprint).

### 10.2 Job card

Title in `title-sm` · team / location / work mode in caption · a status dot and word (Open / Paused / Closed) · a "people" line ("48 candidates · 6 strong fits · 3 new today") · primary link "Review candidates". No progress bars or sparklines on the card.

### 10.3 Profile header

120 px orbit ring (recruiter view) or avatar (candidate's own view) · name in `title-lg` · headline · location and contact actions · stage control (recruiter only) · "Last updated" caption. Sticky on scroll, collapsing to a 64 px bar with name, ring and the stage control.

### 10.4 Candidate opportunity card (candidate side)

Company initial tile · role title · location and work mode · fit label with ring · "Why you might like this" (one line) · a "Save" toggle and a primary "View role" link.

## 11. Feedback and states

### 11.1 Toasts

Bottom-centre on mobile, bottom-right on desktop, level 2, max 3 stacked. They contain an icon, one sentence, and an optional single action ("Undo", "View"). Success and info toasts dismiss after 6 s and pause on hover or focus; errors stay until dismissed. They are announced through a polite live region (assertive for errors). Toasts confirm actions; anything the user must act on goes in an inline alert instead.

### 11.2 Inline alerts

A full-width tint for the status, an icon, a `label` title, one or two sentences of `body` and an optional action link. Used for page-level issues ("3 CVs couldn't be read. Review them").

### 11.3 Empty states

The pattern is: illustration (≤120 px) → `title-md` saying what will be here → one `body` sentence on why it's useful → one primary action. **First-use empty** ("No roles yet") is different from **no-results empty** ("No candidates match these filters", with a "Clear filters" action) and from **all-done empty** ("You've reviewed everyone new. Nice work.", with no illustration and a sunflower check).

### 11.4 Loading

- **Under 300 ms:** show nothing (avoids flicker).
- **Content loads:** skeletons that match the final layout. Static shapes in `--muted` with a gentle shimmer (stopped under reduced motion). The current `.skeleton` utility stays, with new colours.
- **AI work (seconds to minutes):** a progress row with plain-language steps ("Reading the CV" → "Finding skills" → "Comparing with the role"), never a spinner alone. Bulk uploads show "8 of 12 ready", and finished items become usable immediately.
- **Full-screen loader** (`components/loading-screen.tsx`): only on the first app load. The symbol's ring rotates once, then holds still.

### 11.5 Errors

Each error says what happened, why if we know, and what to do, and it keeps the user's input. Raw messages (`Error: {c.error}`) are never shown; they go in a "Technical details" disclosure for admins. Network loss shows a persistent top banner: "You're offline. We'll keep your changes and sync when you're back."

## 12. Accessibility rules (apply to every component)

- WCAG 2.2 AA is the floor. The contrast table in §2.3 lists the only colour pairs allowed for text.
- Every interactive element is reachable and usable by keyboard in a logical order, with a visible ring (§2.2) that is never hidden behind sticky headers (2.4.11). Sticky elements use `scroll-padding-top`.
- Target size is at least 24 × 24 CSS px everywhere (2.5.8), and 44 × 44 for primary controls and anything on touch layouts.
- Use semantic HTML first: `button`, `a`, `nav`, `main`, `h1–h3` in order, `table` for tabular data. ARIA only to fill gaps.
- Dragging (e.g. moving candidates between stages) always has a non-drag alternative (2.5.7): the stage menu.
- Live regions for async results, toasts and filter counts. Never move focus unexpectedly.
- Text resizes to 200 % without loss; layouts reflow at 320 px CSS width (1.4.10).
- Respect `prefers-reduced-motion`, `prefers-color-scheme` (with a manual override that's remembered), and `forced-colors` (rings and borders use `CanvasText` / `Highlight`).
