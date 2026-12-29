import { useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useInView } from "framer-motion";
import { Check, Eye, EyeOff, Pause, Search } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { OrbitRing } from "@/components/fit";
import { cn } from "@/lib/utils";
import type { Next } from "./examples";
import { EASE, useCalm, useSequence } from "./motion";
import { SectionHead } from "./page-parts";
import type { Side } from "./travel";

/** Things that arrive one after another inside a preview. */
function Arrive({ i, children, className }: { i: number; children: ReactNode; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.1 + i * 0.16, ease: EASE }}>
      {children}
    </motion.div>
  );
}
const card = "on-paper rounded-lg bg-white p-4 text-[#17153B] shadow-raised";
const soft = "text-[#625E75]";
const Tick = ({ on = true }: { on?: boolean }) => (
  <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full", on ? "bg-[#ECF5F1] text-[#2C6B5A]" : "border border-dashed border-[#8F887C] text-[#2E2B45]")}>
    {on && <Check className="h-4 w-4" />}
  </span>
);

const Lines = ({ rows }: { rows: [string, string][] }) => (
  <div className="w-full space-y-3">
    {rows.map(([a, b], i) => (
      <Arrive key={a} i={i} className={cn(card, "flex items-center gap-3")}>
        <Tick />
        <span className="min-w-0 flex-1"><span className="block text-label font-semibold">{a}</span><span className={cn("block text-caption", soft)}>{b}</span></span>
      </Arrive>
    ))}
  </div>
);

function Visible() {
  const calm = useCalm();
  const [on, set] = useState(false);
  const auto = useSequence(1, 900, !calm);
  const shown = on !== (auto === 1);
  return (
    <div className="flex w-full flex-col items-center gap-6">
      <motion.div className={cn(card, "flex w-full max-w-[300px] items-center gap-3")} animate={{ opacity: shown ? 1 : 0.55, scale: shown ? 1 : 0.95 }} transition={{ duration: 0.4, ease: EASE }}>
        <Avatar name="Amira Haddad" size={44} />
        <span><span className="block text-label font-semibold">Amira Haddad</span><span className={cn("block text-caption", soft)}>Frontend engineer, Cairo</span></span>
      </motion.div>
      <button type="button" role="switch" aria-checked={shown} aria-label="Profile visible to hiring teams" onClick={() => set(!on)} className={cn("flex h-14 w-28 items-center rounded-full p-1.5 transition-colors duration-gentle", shown ? "justify-end bg-[#FF6B4A]" : "justify-start bg-[#625E75]")}>
        <motion.span layout transition={{ type: "spring", stiffness: 420, damping: 30 }} className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#17153B]">
          {shown ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
        </motion.span>
      </button>
      <p className="text-body-lg font-medium text-[#FBF8F4]">{shown ? "Hiring teams can find you" : "Hidden from everyone"}</p>
    </div>
  );
}

function Letter() {
  const words = "I've spent six years building web products. Last year I rebuilt a checkout in React and TypeScript with a team of four.".split(" ");
  const n = useSequence(words.length, 70, true);
  return (
    <div className={cn(card, "w-full p-6 text-body-lg leading-relaxed")}>
      <span className="sr-only">{words.join(" ")}</span>
      <p aria-hidden>{words.map((w, i) => <span key={i} className={cn("transition-opacity duration-base", i < n ? "opacity-100" : "opacity-15")}>{w} </span>)}</p>
      <p className={cn("mt-4 text-caption", soft)}>From two facts you confirmed</p>
    </div>
  );
}

const PREVIEW: Record<string, () => ReactNode> = {
  profile: () => <Lines rows={[["React and TypeScript, 6 years", "From your CV, confirmed by you"], ["Led a team of four", "Confirmed by you"], ["Accessible booking flow", "From your CV, confirmed by you"]]} />,
  jobs: () => (
    <div className="w-full space-y-3">
      {[["Frontend Engineer", "Dubai, on site"], ["React Developer", "Remote, open to Egypt"], ["Product Engineer", "Riyadh, hybrid"]].map(([a, b], i) => (
        <Arrive key={a} i={i} className={cn(card, "flex items-center justify-between gap-3")}>
          <span><span className="block text-label font-semibold">{a}</span><span className={cn("block text-caption", soft)}>{b}</span></span>
          <span className="shrink-0 text-caption font-medium text-[#2C6B5A]">Checked today</span>
        </Arrive>
      ))}
    </div>
  ),
  open: () => (
    <div className="w-full">
      <Lines rows={[["Location", "Remote, anywhere in the region"], ["Visa", "Not needed for remote work"], ["Time zone", "Four shared hours with the team"]]} />
      <Arrive i={3.5}><p className="mt-6 text-center font-display text-title-lg text-[#FBF8F4]">Open to you</p></Arrive>
    </div>
  ),
  letters: Letter,
  log: () => (
    <div className="w-full space-y-3">
      {[["Frontend Engineer, Dubai", "Interview on Thursday", "#ECF5F1", "#2C6B5A"], ["React Developer, remote", "Sent six days ago", "#F1F0FB", "#4D45A3"], ["Product Engineer, Riyadh", "No reply in 14 days", "#FFF7E6", "#7A5200"]].map(([a, b, bg, fg], i) => (
        <Arrive key={a} i={i} className={card}>
          <span className="block text-label font-semibold">{a}</span>
          <span className="mt-2 inline-block rounded-full px-3 py-1 text-caption font-medium" style={{ background: bg, color: fg }}>{b}</span>
        </Arrive>
      ))}
    </div>
  ),
  visible: Visible,
  review: () => (
    <div className={cn(card, "w-full p-6")}>
      <p className="font-display text-title-md">Your week</p>
      {[["Applications", 7, "#17153B"], ["Replies", 2, "#FF6B4A"], ["Interviews", 1, "#3F8F7A"]].map(([a, n, c], i) => (
        <div key={a} className="mt-4">
          <p className="flex justify-between text-label"><span>{a}</span><span className="tabular">{n}</span></p>
          <span className="mt-1.5 block h-3 rounded-full bg-[#F4EFE8]"><motion.span className="block h-full origin-left rounded-full" style={{ background: c as string, width: `${(Number(n) / 7) * 100}%` }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.8, delay: 0.2 + i * 0.12, ease: EASE }} /></span>
        </div>
      ))}
      <p className={cn("mt-5 text-body", soft)}>Both replies came from jobs where you were a strong fit.</p>
    </div>
  ),
  practice: () => (
    <div className="w-full space-y-3">
      <Arrive i={0} className={cn(card, "mr-8")}><p className="text-body">You rebuilt a checkout. What would you do differently now?</p></Arrive>
      <Arrive i={3} className="ml-8 rounded-lg bg-[#FF6B4A] p-4 text-[#17153B]"><p className="text-body">I'd test with real shoppers before we changed the payment step.</p></Arrive>
      <Arrive i={6} className={cn(card, "mr-8")}><p className="text-body"><b className="font-semibold">Good, specific answer.</b> Add how you'd find those shoppers.</p></Arrive>
    </div>
  ),
  skills: () => (
    <div className="w-full text-[#FBF8F4]">
      <p className="font-display text-title-lg">GraphQL</p>
      <p className="mt-1 text-body text-[#FBF8F4]/80">Asked for in 6 of the 10 jobs you saved</p>
      <div className="mt-6 grid grid-cols-5 gap-3">
        {Array.from({ length: 10 }, (_, i) => (
          <motion.span key={i} className="aspect-square rounded-full" style={{ background: i < 6 ? "#FF6B4A" : "#3a3570" }} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18, delay: i * 0.06 }} />
        ))}
      </div>
    </div>
  ),
  autopilot: () => (
    <div className="w-full">
      {[["Frontend Engineer, Dubai", 86], ["React Developer, remote", 83], ["UI Engineer, Abu Dhabi", 81]].map(([a, n], i) => (
        <Arrive key={a} i={i * 1.6} className={cn(card, "mb-3 flex items-center gap-3")}>
          <OrbitRing value={n as number} size={36} />
          <span className="flex-1 text-label font-semibold">{a}</span>
          <span className="text-caption font-medium text-[#2C6B5A]">Applied</span>
        </Arrive>
      ))}
      <p className="mt-5 flex items-center justify-between text-label text-[#FBF8F4]">3 of 5 today <span className="flex items-center gap-2 rounded-full bg-[#FBF8F4] px-4 py-2 text-[#17153B]"><Pause className="h-4 w-4" /> Pause</span></p>
    </div>
  ),
  find: () => (
    <div className="w-full space-y-3">
      <Arrive i={0} className={cn(card, "flex items-center gap-3 text-body")}><Search className="h-5 w-5 shrink-0" /> React, accessibility, Cairo</Arrive>
      {[["Amira Haddad", "Built an accessible booking flow"], ["Nour Salem", "Five years of React, open to Dubai"]].map(([a, b], i) => (
        <Arrive key={a} i={i * 1.5 + 2} className={cn(card, "flex items-center gap-3")}>
          <Avatar name={a} size={44} /><span><span className="block text-label font-semibold">{a}</span><span className={cn("block text-caption", soft)}>{b}</span></span>
        </Arrive>
      ))}
    </div>
  ),
  team: () => (
    <div className="flex w-full flex-col items-center gap-6">
      <div className="flex -space-x-4">
        {["Hana Zaki", "Tarek Aziz", "Mona Said", "Rami Issa"].map((n, i) => (
          <motion.span key={n} className="rounded-full ring-4 ring-[#17153B]" initial={{ x: 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 20, delay: 0.15 + i * 0.14 }}><Avatar name={n} size={72} /></motion.span>
        ))}
      </div>
      <p className="text-center text-body-lg font-medium text-[#FBF8F4]">Four people, one shared list</p>
    </div>
  ),
  billing: () => <Lines rows={[["Your plan", "See what's included"], ["Payment", "Update your card"], ["Invoices", "Download any month"]]} />,
};

/** What isn't built yet. Every description is always on the page; the picture changes with the choice. */
export function ComingNext({ side, items, title, children }: { side: Side; items: Next[]; title: string; children: ReactNode }) {
  const [i, set] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { amount: 0.3 });
  const View = PREVIEW[items[i].id];
  const picture = (id: string) => (
    <>
    <div className="relative flex min-h-[400px] items-center justify-center overflow-hidden rounded-xl bg-[#17153B] px-6 pb-8 pt-16 dark:bg-[#232050] lg:min-h-[480px]">
      <span className="absolute left-5 top-5 rounded-full bg-[#F2B84B] px-3 py-1 text-caption font-semibold text-[#17153B]">Coming next</span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={id + (seen ? "" : "-wait")} className="flex w-full max-w-[380px] justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          <View />
        </motion.div>
      </AnimatePresence>
    </div>
    <p className="mt-3 text-caption text-muted-foreground">An early picture with example content. The finished feature may look different.</p>
    </>
  );
  return (
    <section ref={ref} className={side === "seeker" ? "" : "bg-accent"}>
      <div className="container py-20 sm:py-28">
        <SectionHead title={title}>{children}</SectionHead>
        <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
          <ul>
            {items.map((x, k) => (
              <li key={x.id} className="border-b border-border">
                <button type="button" aria-expanded={k === i} onClick={() => set(k)} onMouseEnter={() => window.matchMedia("(min-width:1024px)").matches && set(k)} className="relative w-full py-4 pl-8 text-left">
                  {k === i && <motion.span layoutId={"next-core-" + side} className="absolute left-1 top-[1.45rem] h-3 w-3 rounded-full bg-primary" transition={{ type: "spring", stiffness: 260, damping: 26 }} />}
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-title-sm">{x.title}</span>
                    {x.paid && <span className="rounded-full border border-input px-2.5 py-0.5 text-caption font-medium">Paid</span>}
                  </span>
                  <span className="mt-0.5 block text-body text-muted-foreground">{x.text}</span>
                </button>
                {k === i && <div className="pb-6 lg:hidden">{picture(x.id)}</div>}
              </li>
            ))}
          </ul>
          <div className="hidden lg:block"><div className="sticky top-24">{picture(items[i].id)}</div></div>
        </div>
      </div>
    </section>
  );
}
