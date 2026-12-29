/** Example content for the marketing pages. Nobody here is real, and no real companies are named. */

export const CV = [
  { id: "sum", t: "Frontend engineer, six years building web products" },
  { id: "h1", h: "Senior Frontend Engineer, 2023 to now" },
  { id: "checkout", t: "Rebuilt the checkout in React and TypeScript with a team of four" },
  { id: "booking", t: "Made the booking flow usable by keyboard and screen reader" },
  { id: "h2", h: "Frontend Engineer, 2020 to 2023" },
  { id: "components", t: "Set up shared components used by three product teams" },
  { id: "tests", t: "Wrote automated tests for the payment pages" },
  { id: "h3", h: "Skills" },
  { id: "skills", t: "React, TypeScript, CSS, Jest, accessibility, Figma" },
] as { id: string; t?: string; h?: string }[];

export const cvText = (id: string) => CV.find((l) => l.id === id)?.t ?? "";

export type Req = { need: string; ev?: string; gap?: string };
export type Job = { id: string; title: string; short: string; place: string; fit: number; verdict: string; reqs: Req[] };

export const JOBS: Job[] = [
  {
    id: "fe", title: "Frontend Engineer", short: "Frontend", place: "Dubai", fit: 86,
    verdict: "Worth applying. One gap to think about first.",
    reqs: [
      { need: "React and TypeScript", ev: "checkout" },
      { need: "Accessible interfaces", ev: "booking" },
      { need: "Shared component libraries", ev: "components" },
      { need: "Automated testing", ev: "tests" },
      { need: "GraphQL", gap: "Not found in this CV. If you've used it, say where." },
    ],
  },
  {
    id: "fs", title: "Full-stack Developer", short: "Full-stack", place: "Cairo", fit: 57,
    verdict: "Half of this job is backend work your CV doesn't show.",
    reqs: [
      { need: "React and TypeScript", ev: "checkout" },
      { need: "Automated testing", ev: "tests" },
      { need: "Design to code", ev: "skills" },
      { need: "Node.js APIs", gap: "Not found in this CV." },
      { need: "PostgreSQL", gap: "Not found in this CV." },
    ],
  },
  {
    id: "mo", title: "Mobile Engineer", short: "Mobile", place: "Remote", fit: 34,
    verdict: "Mostly mobile experience. Your time may go further elsewhere.",
    reqs: [
      { need: "TypeScript", ev: "checkout" },
      { need: "Automated testing", ev: "tests" },
      { need: "React Native", gap: "Not found in this CV." },
      { need: "App store releases", gap: "Not found in this CV." },
      { need: "Offline storage", gap: "Not found in this CV." },
    ],
  },
];

export type Person = { id: string; name: string; file: string; place: string; years: number; fit: number; why: string; has: string[]; build: string[] };

/** In the order their CVs arrived. The role is the Frontend Engineer job above. */
export const PEOPLE: Person[] = [
  { id: "youssef", name: "Youssef Adel", file: "youssef_cv.docx", place: "Alexandria", years: 2, fit: 52, why: "Solid React basics, little testing so far", has: ["React", "CSS"], build: ["TypeScript", "Testing", "GraphQL"] },
  { id: "lina", name: "Lina Farouk", file: "lina-farouk.pdf", place: "Amman", years: 4, fit: 71, why: "Strong React work, accessibility not shown", has: ["React", "TypeScript", "Testing"], build: ["Accessibility", "GraphQL"] },
  { id: "amira", name: "Amira Haddad", file: "Amira_Haddad.pdf", place: "Cairo", years: 6, fit: 86, why: "Covers four of five needs, each with proof", has: ["React", "TypeScript", "Accessibility", "Testing"], build: ["GraphQL"] },
  { id: "karim", name: "Karim Nabil", file: "KN-resume.pdf", place: "Riyadh", years: 9, fit: 64, why: "Senior, but mostly backend in recent years", has: ["TypeScript", "GraphQL", "Testing"], build: ["Accessibility", "Design systems"] },
  { id: "omar", name: "Omar Nasser", file: "omar.cv.docx", place: "Dubai", years: 5, fit: 81, why: "Led a component library, writes tests", has: ["React", "TypeScript", "Design systems", "Testing"], build: ["Accessibility"] },
];

export type Next = { id: string; title: string; text: string; paid?: boolean };

export const NEXT_SEEKER: Next[] = [
  { id: "profile", title: "A private career profile", text: "Your experience in one place, built from your CV and confirmed by you." },
  { id: "jobs", title: "Tech jobs, collected", text: "Openings from many sources in one list, with duplicates and closed jobs removed." },
  { id: "open", title: "Is this job really open to me?", text: "Location, visa and time zone rules checked before you spend an evening applying." },
  { id: "letters", title: "Cover letters and screening answers", text: "First drafts built from facts you've confirmed." },
  { id: "log", title: "An application log", text: "Where you applied, what you sent and who still owes you a reply." },
  { id: "visible", title: "A profile you can switch on", text: "Let hiring teams find you, or stay hidden. One switch, your choice." },
  { id: "review", title: "A weekly review", text: "What worked this week, what didn't and what to try next." },
  { id: "practice", title: "Interview practice", text: "Questions drawn from the job and your own CV, with feedback on your answers." },
  { id: "skills", title: "Skills to build", text: "The skill that keeps showing up in jobs you want, and where to start." },
  { id: "autopilot", title: "Autopilot for strong matches", text: "Applies for you, up to about five a day, only where the match is strong.", paid: true },
];

export const NEXT_HIRING: Next[] = [
  { id: "find", title: "Search people who want to be found", text: "Job seekers who switched their profile on, each with an explanation of the match." },
  { id: "team", title: "Invite your team", text: "Bring colleagues into your workspace and review the same people together." },
  { id: "billing", title: "Plans and billing", text: "Pick a plan and manage it from your settings." },
];
