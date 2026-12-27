# OrbitTalent Design References

**Direction B: Human-Centered** · Planning draft · December 2026

These products are references for *how they think*, not templates. For each one we note what to learn, what to deliberately leave behind, and how OrbitTalent's version differs. Notes are based on the products' public, widely known patterns. Before Phase 2 starts, the design lead should re-check each one hands-on, because products change.

---

## Linear: consistency and interaction quality

**Learn**
- Every interaction feels the same everywhere: menus, shortcuts, state changes. Consistency is the product's personality.
- Keyboard-first without excluding mouse users: a command menu (`Ctrl/⌘ K`), single-key shortcuts that are discoverable from menus.
- Optimistic updates: actions feel instant, and errors roll back politely.
- Restrained motion that is fast and purposeful.

**Leave behind**
- The dark, dense, engineer-oriented look. OrbitTalent's users include nervous first-time job seekers as well as power users.
- Monochrome restraint taken to the point of coldness.

**OrbitTalent's version:** the same discipline (one menu component, one toast, shortcuts for recruiters, optimistic stage changes with Undo) on a warm paper canvas, in friendlier type.

## Notion: approachable product experience

**Learn**
- Empty pages that invite you in instead of instructing you.
- Inline editing: you change things where you see them, not in a separate form.
- Calm neutral surfaces, with personality from type and small illustrations.

**Leave behind**
- The "blank canvas" freedom. Hiring needs guided structure, not infinite flexibility.
- The heavy use of hidden hover affordances, which fail on touch and for discoverability.

**OrbitTalent's version:** inline editing on the candidate profile and role criteria; ink-line illustrations only at empty and success moments; structure always visible, never hidden behind hover.

## Airbnb: human-centred presentation and usability

**Learn**
- People and places are presented with care: names, faces and trust signals sit up front.
- Search and filters that use the user's words ("Entire home", "Self check-in"), not database fields.
- A careful, cross-platform design system where mobile is first-class.
- Clear step-by-step flows with progress and summaries before commitment.

**Leave behind**
- Photography-led layouts. CVs aren't listings, and photos of candidates invite bias.
- Marketplace urgency tactics ("Only 1 left!").

**OrbitTalent's version:** candidate cards that lead with name and story, initials instead of photos, filters in human language ("Has React", "Open to remote"), and a review step before any irreversible action.

## Duolingo: encouraging feedback

**Learn**
- Progress is always visible and always framed positively.
- Feedback arrives immediately after each action.
- Gaps are presented as the next thing to learn, not as failure.

**Leave behind**
- The mascot, streak pressure, guilt-based notifications and loud gamification. A job search is stressful enough; we don't add pressure.
- Saturated colour everywhere and bouncy animation.

**OrbitTalent's version:** "Skills to build" in place of "missing skills"; a profile-strength checklist instead of a percentage; one quiet sunflower check at real milestones (first role opened, application sent); no streaks, badges or points.

## Wellfound: career and opportunity discovery

**Learn**
- Transparency up front: salary, equity, team size and work mode visible before you click.
- One profile reused across many applications, so candidates don't retype.
- Two-sided thinking: the same product has to serve job seekers and recruiters.

**Leave behind**
- Startup-specific framing (funding rounds, equity-first).
- A dense, list-heavy browsing experience.

**OrbitTalent's version:** opportunity cards that show work mode and location up front; one profile and default CV reused for every application (WCAG 3.3.7 redundant entry); a fit explanation that Wellfound doesn't offer, so candidates see *why* a role suits them.

## Headspace: warmth, clarity, emotional accessibility

**Learn**
- Warm colour and soft, rounded shapes lower anxiety.
- Very short sentences, generous whitespace, one thing per screen in stressful moments.
- Illustration with a consistent, simple vocabulary.

**Leave behind**
- Full-bleed, saturated colour fields and character illustrations. That's too soft for a professional tool that recruiters use all day.
- Slow, meditative pacing in places where recruiters need speed.

**OrbitTalent's version:** the warm paper canvas and coral core give warmth; one-thing-per-screen pacing in candidate onboarding and on application results; a fast, dense-enough pace on recruiter screens.

---

## What's ours alone

These elements together make OrbitTalent recognisable without its logo:

1. **The orbit ring.** Fit shown as an open, segmented ring around a coral core, taken straight from the logo. No other product's score looks like this.
2. **Navy on coral.** Our primary buttons are the logo coral with navy text. It's warm and confident, and unlike the white-on-blue default of most SaaS.
3. **Warm paper canvas.** `#FBF8F4` everywhere, with white only for raised surfaces.
4. **"Skills to build."** The language of growth instead of deficit, used consistently on both sides of the product.
5. **"How we worked this out."** Every AI conclusion has the same lavender disclosure explaining it in plain words.
6. **Ink-line illustrations with one coral dot.** Built from the logo's arcs, used sparingly.

## Anti-patterns we've committed to avoiding

From the brief (§9), with the specific form each would take in OrbitTalent:

| Avoid | What it would look like here | Instead |
|---|---|---|
| Generic AI SaaS template | Purple gradient hero, "Supercharge your hiring with AI ✨" | Plain headline about people finding each other, product screenshot, one coral button |
| Excessive gradients | Gradient buttons, gradient text on the score | Flat fills. Gradients appear nowhere in the product. |
| Excessive glassmorphism | Today's `.glass` blur cards | Flat surfaces with a 1 px border |
| Unnecessary animation | Count-up numbers, staggered card entrances | The motion allowlist in DESIGN_SYSTEM §7 |
| Random floating elements | Floating avatars and orbs around the hero | A real screenshot of the People tab |
| Overloaded dashboards | 8 stat tiles on Job Overview | "Today" as a to-do list; Insights limited to 3 views |
| Cards inside cards | Bordered "Scores" card inside a bordered profile card | Sections separated by spacing and dividers |
| Inconsistent spacing | Ad-hoc `py-4`/`p-5`/`gap-3` mixes | The 4-pt scale and context table in DESIGN_SYSTEM §4 |
| Distracting decoration | Background blobs, confetti | Illustrations only at empty and success moments |
| Fake functionality | "Coming soon" buttons, dead Terms link | Ship a control only when it works |
