# OrbitTalent Brand Identity

**Direction B: Human-Centered** · Planning draft · December 2026

> Human first, intelligent second, technical only when necessary.

This document sets out who OrbitTalent is, how it looks and how it speaks. [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) turns it into tokens and components, and [REDESIGN_BLUEPRINT.md](REDESIGN_BLUEPRINT.md) applies it to real screens.

---

## 1. What we believe

Hiring is two people trying to find each other. One has a career they care about; the other has a team they're trying to build. Most recruitment software forgets the first person entirely and buries the second under dashboards.

OrbitTalent exists to make that search feel more human. The AI does real work underneath, reading CVs, extracting skills and estimating fit, but it should be noticed through its results, not its machinery. When we do show the machinery, we show it to explain a decision, never to impress.

**The test for any screen:** would a nervous candidate or a busy recruiter feel *helped* by it?

## 2. Personality

Seven traits, each with a line on each side. The "doesn't mean" column matters as much as the first; it is where most brands drift.

| Trait | This means | This doesn't mean |
|---|---|---|
| **Human** | We talk to people by name and write in the second person. Candidates are people, not files. | Fake intimacy, emoji in every message, "Hey friend!" |
| **Friendly, professional** | Warm colours and plain words, with a layout that stays orderly and calm. | Cartoon mascots, bouncing buttons, jokes in error messages. |
| **Intelligent, not intimidating** | We explain AI conclusions in one plain sentence, with the evidence beside it. | Showing model names, cost tiers or confidence decimals to end users. |
| **Optimistic** | Gaps are framed as "skills to grow"; empty states point to the next step. | Hiding bad news or pretending every match is great. |
| **Trustworthy, transparent** | Every score comes with its reasons. People can correct what we got wrong. | Black-box rankings. Burying how data is used. |
| **Modern** | Current type, careful spacing, considered motion. | Trend-chasing: heavy glass, neon gradients, floating 3D blobs. |
| **Inclusive** | AA contrast everywhere, keyboard and screen-reader support, language that doesn't assume age, gender or background. | Accessibility treated as a later phase. |

## 3. The logo

### What it means

The mark is an open orbit around a coral core. We read it as **a person at the centre, with opportunities moving around them until one connects.** The gaps in the ring matter: the orbit is open, never a closed system. That reading drives the visual system. The coral core becomes our primary colour, and the ring becomes the shape of our match visualisation (see DESIGN_SYSTEM.md §9).

### How it's used

The existing artwork in `OrbitTalent-logo/` is used **as is**. This rebrand doesn't redraw or recolour it.

| Version | File | Use on |
|---|---|---|
| Horizontal, colour | `svg/orbittalent-horizontal-color.svg` | Canvas, surface and other light backgrounds (default) |
| Horizontal, on-dark | `svg/orbittalent-horizontal-on-dark.svg` | Dark mode, dark photography, footer bands |
| Stacked, colour / on-dark | `svg/orbittalent-stacked-*.svg` | Square spaces: sign-in card, social avatars |
| Symbol only | `svg/orbittalent-symbol-*.svg` | Collapsed sidebar, favicon, mobile top bar, loading screen |
| Black / white | `*-black.svg`, `*-white.svg` | One-colour print, embossing, partner co-branding |

- **Clear space:** leave at least the diameter of the coral core on every side.
- **Minimum size:** horizontal lockup 96 px wide on screen; symbol 20 px. Below 20 px use `app/favicon.svg`.
- **Don't** put the colour logo on coral, on photos without a scrim, or inside a container with a shadow. Don't animate the wordmark. The only motion allowed is a slow single rotation of the ring on the loading screen, and only when reduced motion is off.

## 4. Colour, in brief

The full palette, tokens and contrast table are in DESIGN_SYSTEM.md §2. These are the decisions and why we made them.

| Role | Colour | Why |
|---|---|---|
| Primary, *Ember* | `#FF6B4A` | It's the coral core of the logo: warm, optimistic and unusual in HR software, where blue dominates. Primary buttons use it with navy text (6.18:1) rather than white text, which would fail contrast. That navy-on-coral pairing is our most recognisable detail. |
| Ink | `#17153B` | The logo's navy, used for headings and main text. Text and logo now share one colour. |
| Canvas | `#FBF8F4` | A warm paper off-white instead of clinical white. It is the biggest single reason the product feels welcoming. White `#FFFFFF` is kept for raised surfaces so cards lift gently off the page. |
| Sage | `#3F8F7A` | Growth and matched skills. A calm green, deliberately not a traffic-light "pass". |
| Lavender | `#8E86D9` | Marks AI insight and focus. It points back to the orbit without competing with coral. |
| Sunflower | `#F2B84B` | Small moments of celebration and highlight. Used rarely. |

**Retired:** the current app indigo `#3028C8` (`frontend/src/styles.css`). It doesn't appear in the logo, it puts OrbitTalent in the crowd of blue-violet SaaS tools, and it clashes with the coral core. Retiring it brings the product and the brand into one palette.

**Proportions:** roughly 70 % warm neutrals, 20 % ink, 8 % ember, 2 % accents. Coral is most powerful when it's rare. One primary action per view.

## 5. Typography, in brief

- **Bricolage Grotesque** for headings. A grotesque with slightly irregular, hand-tuned shapes, so it feels made by people and is still clearly professional. We use it at 600 weight, in sentence case, and never larger than 40 px inside the product.
- **Figtree** for everything else. Open, round and very readable at small sizes, with tabular figures for numbers in tables and scores.

Both are free (SIL Open Font License) on Google Fonts. Details in DESIGN_SYSTEM.md §3.

## 6. Voice and tone

### How we write

1. **Say what happened, then what to do next.** Every message answers "so what now?"
2. **Use people's names.** "Amira's CV is ready", not "Candidate #48 processed".
3. **Plain words over system words.** "Reading the CV" over "Parsing document"; "fit" over "score" where we can.
4. **Short, but never curt.** One sentence where one will do. No exclamation marks in errors.
5. **Explain AI in one sentence, with the evidence beside it.** "Strong fit: 9 of 11 must-have skills, including React and TypeScript."
6. **Own our mistakes.** "We couldn't read this file" rather than "Invalid file".

### Same voice, two tones

| | Candidates | Recruiters |
|---|---|---|
| Tone | Encouraging, patient, reassuring | Confident, efficient, collegial |
| Focus | Their potential and next step | The decision in front of them |
| Gaps framed as | "Skills you could build" | "Not found in this CV", stated neutrally, never as a judgement |
| Avoid | "Rejected", "unqualified", "low score" | Jargon about tiers, tokens, caches or model names |

### Before and after

| Moment | Today / robotic | OrbitTalent |
|---|---|---|
| CV uploaded | "Upload successful. Processing…" | "Got it. We're reading your CV now; this usually takes under a minute." |
| Bulk upload done | "12 files processed" | "All 12 CVs are in. 3 look like strong fits for Senior Frontend Engineer." |
| Scoring failed | "Error: {raw error}" | "We couldn't read *amira-cv.pdf*. It may be a scanned image. Try a text-based PDF or Word file." |
| Empty job list | "No jobs found" | "No roles yet. Start with the one you're hiring for most urgently." |
| Candidate moved | "Stage updated" | "Moved Amira to Interview. Want to send her a note?" |
| Loading match | "Loading…" | "Comparing skills with the role…" |
| AI explanation | "LLM score: 0.82 (T3)" | "Strong fit. She covers 9 of 11 must-have skills; Kubernetes is the main gap." |
| Candidate not progressed (candidate-facing) | "Application rejected" | "This role went to another candidate. Here are three that fit your skills well." |
| Destructive confirm | "Are you sure?" | "Delete this job and its 48 candidates? This can't be undone." |

### Words we avoid

- *Processed, executed, invalid, failed to* (in user-facing copy). Use what actually happened.
- *Rejected, unqualified* in anything a candidate sees. Recruiters can keep a "Not moving forward" stage.
- *AI-powered, revolutionary, supercharge, seamless.* Show the result instead.
- Internal vocabulary: *tier, cascade, embedding, cache hit, token, LLM.*

## 7. Illustration and imagery

- **Style:** simple line drawings in ink at 1.5 px stroke, with one coral dot as the focal point and an optional flat sage or lavender shape. They are built from the logo's own shapes: arcs, gaps and a core.
- **Where:** onboarding steps, empty states, success moments, the 404 page. Nowhere else. Data screens stay clean.
- **People:** if we show people, we use abstract, inclusive figures with no specific skin tone (ink line plus a flat fill), never stock photography of handshakes or headset-wearing recruiters.
- **Never:** floating 3D shapes, glowing orbs, gradient meshes, decorative particles, robots, brains, circuit boards.
- **Budget:** about 8 illustrations cover the whole product. Each is an inline SVG under 4 KB that reads the theme tokens, so it works in light and dark.

## 8. Iconography

We keep **Lucide** (already in `frontend/package.json`) at 1.75 px stroke, 20 px default, rounded caps. This matches the illustration line and the softer type. Icons sit beside labels and never replace them for primary navigation.
