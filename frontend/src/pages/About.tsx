import { useRef, type ReactNode } from "react";
import { motion, useAnimationFrame, useInView, useMotionValue, type MotionValue } from "framer-motion";
import { Linkedin } from "lucide-react";
import { Link } from "react-router";
import founder from "@/assets/founder.webp";
import { CORAL, CREAM, INK, useCalm } from "@/components/marketing/motion";
import { OrbitMark } from "@/components/marketing/orbit-mark";
import { RiseTitle, SectionHead } from "@/components/marketing/page-parts";
import { SIDE_PATH, TravelLink, type Side } from "@/components/marketing/travel";
import { buttonVariants } from "@/components/ui/button";
import { usePageMeta } from "@/lib/page-meta";
import { cn } from "@/lib/utils";

const inline = "font-medium text-link underline underline-offset-4";

/** What we promise. Each line has to stay true of the product and match /privacy. */
const PROMISES: { title: string; text: ReactNode }[] = [
  {
    title: "We never invent experience",
    text: "Our suggestions reword what's already in your CV. If one adds a number or a date your CV doesn't have, we point it out.",
  },
  {
    title: "Every fit comes with its reasons",
    text: "You see what lines up, what's missing and where in the CV we found it, so you can check it yourself.",
  },
  {
    title: "People make the decisions",
    text: "Scores are suggestions, and they can be wrong. Hiring teams can set rules for the clear cases, and switch them off at any time.",
  },
  {
    title: "Your CV stays yours",
    text: (
      <>
        No employer can see the CVs you upload as a job seeker, and you can delete them whenever you like. Before AI
        reads any CV, our software takes out the name and contact details.{" "}
        <Link to="/privacy" className={inline}>See how we handle CVs</Link>.
      </>
    ),
  },
];

/** Half of the picture. The orbit sits on the line between the halves, and each half shows its own
 *  part of it in its own colours. */
function Half({ side, turn, title, problem, answer }: {
  side: Side;
  turn: MotionValue<number>;
  title: string;
  problem: string;
  answer: string;
}) {
  const hiring = side === "hiring";
  return (
    <div
      className={cn(
        "relative overflow-hidden px-4 md:flex md:min-h-[34rem] md:items-center md:py-20",
        hiring
          ? "pb-16 pt-32 md:justify-end md:pl-0 md:pr-[max(1rem,calc(100%-584px))]"
          : "pb-32 pt-16 md:pl-[max(1rem,calc(100%-584px))] md:pr-0"
      )}
      style={{ background: hiring ? INK : CORAL, color: hiring ? CREAM : INK }}
    >
      <motion.div
        aria-hidden
        className={cn(
          "absolute right-6 h-44 w-44 md:right-auto md:top-1/2 md:-mt-[calc(clamp(13rem,30vw,25rem)/2)] md:h-[clamp(13rem,30vw,25rem)] md:w-[clamp(13rem,30vw,25rem)]",
          hiring
            ? "-top-[5.5rem] md:-left-[calc(clamp(13rem,30vw,25rem)/2)]"
            : "-bottom-[5.5rem] md:-right-[calc(clamp(13rem,30vw,25rem)/2)] md:bottom-auto"
        )}
        style={{ rotate: turn }}
      >
        <OrbitMark arc={hiring ? CREAM : INK} core={hiring ? CORAL : CREAM} className="h-full w-full" />
      </motion.div>
      <div className="relative md:w-[min(21rem,calc(100%-clamp(13rem,30vw,25rem)/2-1.5rem))]">
        <h2 className="text-[clamp(1.9rem,3.2vw,2.75rem)] font-bold leading-[1.05] tracking-[-0.02em]">{title}</h2>
        <p className="mt-4 text-body-lg">{problem}</p>
        <p className="mt-4 text-body-lg font-semibold">{answer}</p>
      </div>
    </div>
  );
}

function BothSides() {
  const box = useRef<HTMLElement>(null);
  const seen = useInView(box);
  const calm = useCalm();
  // One angle for both halves, so the arcs always meet on the line.
  const turn = useMotionValue(0);
  useAnimationFrame((_, dt) => {
    if (seen && !calm) turn.set((turn.get() + Math.min(dt, 50) * 0.004) % 360);
  });
  return (
    <section ref={box} aria-label="The two sides of a job" className="grid md:grid-cols-2">
      <Half
        side="seeker"
        turn={turn}
        title="Looking for a job"
        problem="You send your CV and often hear nothing back. Nobody tells you what was missing, so the next one goes out the same way."
        answer="Orbit Talent shows you where you stand before you apply."
      />
      <Half
        side="hiring"
        turn={turn}
        title="Hiring"
        problem="You have a pile of CVs and too little time for each. It's easy to miss a good person, and hard to explain a choice later."
        answer="Orbit Talent reads every CV and shows you what it found."
      />
    </section>
  );
}

/** The founder's photo, with an orbit in the logo's colours turning round it. */
function Portrait() {
  return (
    <div className="relative h-64 w-64 shrink-0 sm:h-80 sm:w-80">
      <svg viewBox="0 0 100 100" aria-hidden className="absolute inset-0 h-full w-full text-foreground">
        <circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" strokeWidth="0.4" opacity="0.35" />
        <g className="orbit-turn" style={{ animationDuration: "40s" }}>
          <path d="M50 3A47 47 0 0 1 97 50" fill="none" stroke={CORAL} strokeWidth="2.6" />
          <path d="M50 97A47 47 0 0 1 9.3 73.5" fill="none" stroke="currentColor" strokeWidth="2.6" />
          <circle cx="3" cy="50" r="2.8" fill={CORAL} />
        </g>
      </svg>
      <img
        src={founder}
        alt="Mahmoud Refaey, founder of Orbit Talent"
        width={560}
        height={560}
        loading="lazy"
        className="absolute inset-[8%] h-[84%] w-[84%] rounded-full object-cover"
      />
    </div>
  );
}

export default function About() {
  usePageMeta(
    "About us · Orbit Talent",
    "Orbit Talent helps job seekers and hiring teams see who fits a job, with the reasons in plain words. Why we're building it, and what we promise."
  );
  return (
    <>
      <section className="container pb-16 pt-16 sm:pb-24 sm:pt-24">
        <RiseTitle text="Both sides deserve to know why" className="max-w-[13ch]" />
        <p className="mt-6 max-w-[52ch] text-body-lg text-muted-foreground">
          Orbit Talent shows people how their CV fits a job, and shows hiring teams who fits a role. Both get the reasons
          in plain words, not just a score.
        </p>
      </section>

      <BothSides />

      <section className="container py-20 sm:py-28">
        <SectionHead title="What we hold ourselves to" />
        <dl className="mt-10 border-t border-border">
          {PROMISES.map((p) => (
            <div key={p.title} className="grid gap-x-12 gap-y-2 border-b border-border py-7 md:grid-cols-[5fr_7fr]">
              <dt className="font-display text-title-lg text-foreground">{p.title}</dt>
              <dd className="max-w-[60ch] text-body-lg text-muted-foreground">{p.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="founder" className="container pb-20 sm:pb-28">
        <div className="flex flex-col items-start gap-10 md:flex-row md:items-center md:gap-16">
          <Portrait />
          <div>
            <h2 id="founder" className="text-[clamp(1.9rem,3.6vw,2.75rem)] font-semibold leading-[1.1] tracking-[-0.015em]">
              Mahmoud Refaey
            </h2>
            <p className="mt-2 text-title-sm text-foreground">Founder</p>
            <p className="mt-4 max-w-[46ch] text-body-lg text-muted-foreground">
              Mahmoud started Orbit Talent and is building it. Say hello, ask a question or share an idea.
            </p>
            <a
              href="https://www.linkedin.com/in/mahmoudmalrefaey"
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ size: "lg", variant: "secondary" }), "mt-6")}
            >
              <Linkedin aria-hidden /> Connect on LinkedIn
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
        </div>
      </section>

      <section className="border-t border-border bg-secondary">
        <div className="container py-20 sm:py-28">
          <SectionHead title="We're just getting started">
            Orbit Talent is new. It's for everyone, whatever your field, whether you're looking for a job or hiring.
          </SectionHead>
          <p className="mt-4 max-w-[60ch] text-body-lg text-muted-foreground">
            If something is missing, confusing or wrong, we want to hear it. Write to{" "}
            <a href="mailto:hello@orbit-talent.com" className={inline}>hello@orbit-talent.com</a>.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <TravelLink to={SIDE_PATH.seeker} className={buttonVariants({ size: "lg" })}>I&apos;m looking for a job</TravelLink>
            <TravelLink to={SIDE_PATH.hiring} className={buttonVariants({ size: "lg", variant: "secondary" })}>I&apos;m hiring</TravelLink>
          </div>
        </div>
      </section>
    </>
  );
}
