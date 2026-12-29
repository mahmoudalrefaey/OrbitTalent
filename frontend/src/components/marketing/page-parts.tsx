import { Fragment, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CORAL, CREAM, EASE, INK } from "./motion";
import { OrbitMark } from "./orbit-mark";
import { SIDE_PATH, SIGNUP_PATH, TravelLink, type Side } from "./travel";

export function SignUpLink({ side, tone = "coral", className, children }: {
  side: Side;
  /** "ink" for use on the coral panels, where a coral button would disappear. */
  tone?: "coral" | "ink";
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={SIGNUP_PATH[side]}
      className={cn(
        buttonVariants({ size: "lg" }),
        "group",
        tone === "ink" && "bg-[#17153B] text-[#FBF8F4] hover:bg-[#26235a] active:bg-[#26235a]",
        className
      )}
    >
      {children}
      <ArrowRight aria-hidden className="transition-transform duration-base group-hover:translate-x-1" />
    </Link>
  );
}

/** Big page heading whose words rise into place once, when the page opens. */
export function RiseTitle({ text, className }: { text: string; className?: string }) {
  return (
    <h1 className={cn("text-[clamp(2.5rem,5.4vw,4.5rem)] font-bold leading-[1.04] tracking-[-0.02em]", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {text.split(" ").map((word, i) => (
          <Fragment key={i}>
            <span className="-mb-[0.18em] inline-block overflow-hidden pb-[0.18em] align-bottom">
              <motion.span
                className="inline-block"
                initial={{ y: "105%", rotate: 5 }}
                animate={{ y: 0, rotate: 0 }}
                transition={{ duration: 0.8, delay: 0.1 + i * 0.045, ease: EASE }}
              >
                {word}
              </motion.span>
            </span>{" "}
          </Fragment>
        ))}
      </span>
    </h1>
  );
}

export function SectionHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="max-w-2xl">
      <h2 className="text-[clamp(1.9rem,3.6vw,2.75rem)] font-semibold leading-[1.1] tracking-[-0.015em]">{title}</h2>
      {children && <p className="mt-4 max-w-[60ch] text-body-lg text-muted-foreground">{children}</p>}
    </div>
  );
}

/** The top of each home: a full panel in that side's colour, with a working demo rising over its edge. */
export function SideOpening({ side, title, text, action, swap, demo }: {
  side: Side;
  title: string;
  text: string;
  action: string;
  /** Words for the link to the other side. */
  swap: string;
  demo: ReactNode;
}) {
  const seeker = side === "seeker";
  return (
    <section>
      <div className="relative overflow-hidden pb-64 pt-32 sm:pt-20" style={{ background: seeker ? CORAL : INK, color: seeker ? INK : CREAM }}>
        {/* On phones it ends where the top padding does, so it never covers the heading. */}
        <OrbitMark arc={seeker ? INK : CREAM} core={seeker ? CREAM : CORAL} seconds={100} className="absolute -right-[60px] -top-[90px] w-[218px] sm:-right-[12%] sm:-top-[38%] sm:w-[52%]" />
        <div className="container relative">
          <div className="max-w-[min(100%,44rem)]">
            <RiseTitle text={title} className="max-w-[12ch]" />
            <p className="mt-6 max-w-[44ch] text-body-lg font-medium">{text}</p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <SignUpLink side={side} tone={seeker ? "ink" : "coral"}>{action}</SignUpLink>
              <TravelLink to={SIDE_PATH[seeker ? "hiring" : "seeker"]} className="flex h-11 items-center text-label font-semibold underline underline-offset-4">
                {swap}
              </TravelLink>
            </div>
          </div>
        </div>
      </div>
      <motion.div className="container relative -mt-48" initial={{ y: 70 }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 90, damping: 18, delay: 0.25 }}>
        {demo}
      </motion.div>
    </section>
  );
}

/** The bottom of each home, in the other side's colour: one last way in. */
export function SideEnd({ side, title, text, action }: { side: Side; title: string; text: string; action: string }) {
  const seeker = side === "seeker";
  return (
    <section className="relative overflow-hidden" style={{ background: seeker ? INK : CORAL, color: seeker ? CREAM : INK }}>
      <OrbitMark arc={seeker ? CREAM : INK} core={seeker ? CORAL : CREAM} seconds={90} className="absolute -bottom-[160px] -right-[133px] w-[437px] sm:-bottom-[55%] sm:-right-[8%] sm:w-[58%]" />
      <div className="container relative py-24 pb-72 sm:py-36">
        <h2 className="max-w-[14ch] text-[clamp(2.25rem,5vw,4rem)] font-bold leading-[1.05] tracking-[-0.02em]">{title}</h2>
        <p className="mt-5 max-w-[40ch] text-body-lg">{text}</p>
        <SignUpLink side={side} tone={seeker ? "coral" : "ink"} className="mt-8">{action}</SignUpLink>
      </div>
    </section>
  );
}
