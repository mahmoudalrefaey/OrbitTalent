# OrbitTalent Rebrand: Direction B, Human-Centered

Planning documents for the OrbitTalent rebrand. **Status: proposal, not implemented.** No application code or brand asset has been changed.

> Human first, intelligent second, technical only when necessary.

## Read in this order

1. [BRAND_IDENTITY.md](BRAND_IDENTITY.md): who we are, logo use, colour and type decisions, voice and tone, illustration.
2. [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md): tokens (with contrast checked), type scale, spacing, radius, elevation, motion, component specs, the match visualisation.
3. [REDESIGN_BLUEPRINT.md](REDESIGN_BLUEPRINT.md): audit of today's UI, information architecture, recruiter and candidate flows, states, responsive and accessibility plans.
4. [DESIGN_REFERENCES.md](DESIGN_REFERENCES.md): what we take from Linear, Notion, Airbnb, Duolingo, Wellfound and Headspace, what's ours alone, and the anti-patterns we've ruled out.
5. [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md): phases 0–5, backend prerequisites, risks, open decisions, success measures.

## Key decisions at a glance

- **Primary colour is the logo's coral `#FF6B4A`**, used with navy `#17153B` text. The current indigo `#3028C8` is retired.
- **Warm paper canvas `#FBF8F4`**, white for raised surfaces, warm dark mode `#16141F`.
- **Bricolage Grotesque** (headings) + **Figtree** (UI), both free under the SIL Open Font License.
- **Fit is shown as an orbit ring with a plain label** (Strong / Good / Partial / Early fit) and always with reasons. Never a number alone, never red/green.
- **Recruiter app first, candidate portal second.** The portal is new product scope with backend prerequisites (B2–B9 in the roadmap).
- **Internal AI telemetry (tiers, cost, cache) moves to an admin-only page.**

## Brief coverage

| Brief section | Where it's addressed |
|---|---|
| 1. Core design philosophy | BRAND_IDENTITY §1 |
| 2. Brand personality | BRAND_IDENTITY §2 |
| 3. Visual direction: colour | BRAND_IDENTITY §4 (rationale), DESIGN_SYSTEM §2 (HEX values, contrast table) |
| 3. Visual direction: typography | BRAND_IDENTITY §5, DESIGN_SYSTEM §3 |
| 3. Illustrations, shapes, micro-interactions | BRAND_IDENTITY §7–8, DESIGN_SYSTEM §5, §7 |
| 4. Candidate experience | REDESIGN_BLUEPRINT §3.2, §5; DESIGN_SYSTEM §9, §10.4 |
| 4. Recruiter experience | REDESIGN_BLUEPRINT §1, §3.1, §4; DESIGN_SYSTEM §10.1–10.3 |
| 5. Interface and interaction principles | REDESIGN_BLUEPRINT §2, §6; DESIGN_SYSTEM §1, §11 |
| 5. Microcopy | BRAND_IDENTITY §6; state copy in REDESIGN_BLUEPRINT §6 |
| 6. Visual inspiration | DESIGN_REFERENCES |
| 7. Design system requirements | DESIGN_SYSTEM §2–§11 (every listed component is covered) |
| 8. Accessibility and responsiveness | DESIGN_SYSTEM §4, §12; REDESIGN_BLUEPRINT §7–8; ROADMAP Phase 5 |
| 9. Design quality standards | DESIGN_REFERENCES (anti-pattern table); DESIGN_SYSTEM §6–7 |
| 10. Planning instructions | All five docs; no source or asset changes |
| Final vision | BRAND_IDENTITY §1; ROADMAP "How we'll know it worked" |

## A note on history

The brief asked to *revise* an existing proposal. No earlier version of these documents was found in the repository, its branches, stashes or worktrees, so this set was written from scratch for Direction B on the branch `rebrand/human-centered`.
