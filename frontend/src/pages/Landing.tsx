import { Link } from "react-router-dom";
import { ArrowRight, FileText, ListChecks, MessageSquareText, ShieldCheck, Sparkles, Users } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Avatar } from "@/components/avatar";
import { FitBadge } from "@/components/fit";
import { SkillChip } from "@/components/skills";
import { cn } from "@/lib/utils";

const benefits = [
  {
    icon: Users,
    title: "People, not paperwork",
    desc: "Every CV becomes a readable profile with a name, experience and skills, so you can see who someone is at a glance.",
  },
  {
    icon: MessageSquareText,
    title: "Every fit comes with its reasons",
    desc: "See what lines up, which skills are missing and how we worked it out. No black-box rankings, and decisions you can explain.",
  },
  {
    icon: ShieldCheck,
    title: "You stay in charge",
    desc: "OrbitTalent suggests; your team decides. Move people forward in one click and undo just as easily.",
  },
];

const steps = [
  { icon: FileText, title: "Describe the role", desc: "Paste the job description you already have. We pick out the skills that matter, and you can adjust anything." },
  { icon: Sparkles, title: "Add the CVs you've received", desc: "Drop in PDFs or Word files. Each one is read in under a minute." },
  { icon: ListChecks, title: "Meet the people who fit", desc: "Start with the strongest fits, see why they match, and move them forward." },
];

/** Static product preview built from the real components, with example data. */
function ProductPreview() {
  return (
    <figure
      className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-overlay"
      aria-label="Example of a candidate in OrbitTalent"
    >
      <div className="flex items-start gap-3">
        <Avatar name="Amira Haddad" size={44} />
        <div className="min-w-0 flex-1">
          <p className="text-title-sm text-foreground">Amira Haddad</p>
          <p className="text-caption text-muted-foreground">Cairo, Egypt · 6 yrs experience</p>
        </div>
        <FitBadge value={86} />
      </div>
      <p className="mt-4 text-body text-foreground">
        Strong fit. Amira covers 9 of 11 skills this role asks for; Kubernetes is the main one not found in the CV.
      </p>
      <div className="mt-4 space-y-3">
        <div>
          <p className="mb-1.5 text-caption font-semibold text-foreground">What lines up</p>
          <ul className="flex flex-wrap gap-1.5">
            {["React", "TypeScript", "Accessibility", "Design systems"].map((s) => (
              <SkillChip key={s} skill={s} kind="matched" />
            ))}
          </ul>
        </div>
        <div>
          <p className="mb-1.5 text-caption font-semibold text-foreground">Skills to build</p>
          <ul className="flex flex-wrap gap-1.5">
            {["Kubernetes", "GraphQL"].map((s) => (
              <SkillChip key={s} skill={s} kind="missing" />
            ))}
          </ul>
        </div>
      </div>
      <figcaption className="mt-4 border-t border-border pt-3 text-caption text-muted-foreground">
        Example profile. Names and details are illustrative.
      </figcaption>
    </figure>
  );
}

export default function Landing() {
  return (
    <div className="flex flex-col">
      {/* Hero */}
      <section className="container grid items-center gap-12 py-16 sm:py-24 lg:grid-cols-[1.1fr_1fr]">
        <div className="max-w-xl">
          <p className="mb-4 text-label font-semibold text-primary">CV screening for hiring teams</p>
          <h1 className="text-[2.5rem] font-bold leading-[2.875rem] tracking-[-0.015em] text-foreground sm:text-display-lg">
            Find the people who fit, and see why.
          </h1>
          <p className="mt-6 text-body-lg text-muted-foreground">
            OrbitTalent reads every CV you receive, turns it into a clear profile, and explains in plain words how each person lines up with your role. You spend your time talking to the right people.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to="/signup" className={buttonVariants({ size: "lg" })}>
              Get started free <ArrowRight aria-hidden />
            </Link>
            <Link to="/pricing" className={buttonVariants({ variant: "secondary", size: "lg" })}>
              See pricing
            </Link>
          </div>
          <p className="mt-4 text-body text-muted-foreground">
            Looking for a job?{" "}
            <Link to="/signup?as=candidate" className="font-medium text-link underline-offset-4 hover:underline">
              Check and tailor your own CV for free
            </Link>
          </p>
        </div>
        <div className="flex justify-center lg:justify-end">
          <ProductPreview />
        </div>
      </section>

      {/* Benefits */}
      <section className="border-y border-border bg-card">
        <div className="container py-16 sm:py-20">
          <h2 className="max-w-2xl text-title-lg text-foreground sm:text-display-sm">
            Hiring software that remembers there's a person on the other side
          </h2>
          <ul className="mt-10 grid gap-8 md:grid-cols-3">
            {benefits.map((b) => (
              <li key={b.title}>
                <b.icon className="h-6 w-6 text-primary" aria-hidden />
                <h3 className="mt-3 font-sans text-title-sm text-foreground">{b.title}</h3>
                <p className="mt-2 text-body text-muted-foreground">{b.desc}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* How it works */}
      <section className="container py-16 sm:py-20">
        <h2 className="text-title-lg text-foreground sm:text-display-sm">From job description to conversation</h2>
        <p className="mt-3 max-w-prose text-body-lg text-muted-foreground">Three steps, no templates and no spreadsheets.</p>
        <ol className="mt-10 grid gap-8 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-tint font-display text-title-sm text-primary-tint-foreground" aria-hidden>
                {i + 1}
              </span>
              <div>
                <h3 className="font-sans text-title-sm text-foreground">{s.title}</h3>
                <p className="mt-1 text-body text-muted-foreground">{s.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Final CTA */}
      <section className="container pb-20">
        <div className="flex flex-col items-start gap-6 rounded-xl bg-[#17153B] px-6 py-12 text-[#F3EFEA] sm:px-12 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <h2 className="text-title-lg text-[#F3EFEA] sm:text-display-sm">Your first role takes about two minutes</h2>
            <p className="mt-3 text-body-lg text-[#F3EFEA]/80">Set it up, add a few CVs and see who fits, with the reasons why.</p>
          </div>
          <Link to="/signup" className={cn(buttonVariants({ size: "lg" }), "shrink-0")}>
            Get started free <ArrowRight aria-hidden />
          </Link>
        </div>
      </section>
    </div>
  );
}
