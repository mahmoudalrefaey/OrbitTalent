import { useRef, useState, type ReactNode } from "react";
import { AnimatePresence, LayoutGroup, motion, useInView } from "framer-motion";
import { ArrowRight, Download, RotateCcw, Search, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/avatar";
import { FitBadge } from "@/components/fit";
import { SkillChip } from "@/components/skills";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/toast";
import { PEOPLE, type Person } from "./examples";
import { EASE, useSequence, useSize } from "./motion";
import { SectionHead } from "./page-parts";

const byFit = [...PEOPLE].sort((a, b) => b.fit - a.fit);
const first = (n: string) => n.split(" ")[0];

/** 0 pile, 1 spread out and read, 2 rows in the order they arrived, 3 sorted by fit. */
type PilePhase = 0 | 1 | 2 | 3;
const ROW = 82;
const PILE_H = ROW * PEOPLE.length - 10;

function Pile({ phase, picked, onPick }: { phase: PilePhase; picked?: string; onPick: (p: Person) => void }) {
  const ref = useRef<HTMLUListElement>(null);
  const { w } = useSize(ref);
  const narrow = w < 460;
  const pw = narrow ? 88 : 128;
  const ph = narrow ? 118 : 172;
  const mid = (PEOPLE.length - 1) / 2;
  return (
    <ul ref={ref} className="relative w-full" style={{ height: PILE_H }} aria-label="Example applicants">
      {w > 0 && PEOPLE.map((p, i) => {
        const order = phase === 3 ? byFit.indexOf(p) : i;
        const o = i - mid;
        const at =
          phase === 0
            ? { x: w / 2 - pw / 2 + o * 16, y: PILE_H / 2 - ph / 2 + Math.abs(o) * 7 - 8, rotate: [-13, 8, -3, 14, -7][i], width: pw, height: ph }
            : phase === 1
            ? { x: w / 2 - pw / 2 + (o * (w - pw)) / (PEOPLE.length - 1), y: PILE_H / 2 - ph / 2 + o * o * (narrow ? 9 : 14) - 20, rotate: o * 6, width: pw, height: ph }
            : { x: 0, y: order * ROW, rotate: 0, width: w, height: ROW - 10 };
        const row = phase >= 2;
        return (
          <motion.li
            key={p.id}
            className="absolute left-0 top-0 overflow-hidden bg-white text-[#17153B] shadow-overlay"
            style={{ zIndex: phase === 0 ? i : PEOPLE.length - order }}
            initial={false}
            animate={{ ...at, borderRadius: row ? 14 : 4 }}
            transition={{ type: "spring", stiffness: 150, damping: 21, delay: order * 0.05 }}
          >
            <AnimatePresence initial={false}>
              {row ? (
                <motion.div key="row" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, delay: 0.12 }}>
                  <button type="button" aria-pressed={picked === p.id} onClick={() => onPick(p)} className={cn("on-paper flex h-full w-full items-center gap-3 px-4 text-left hover:bg-[#FBF8F4]", picked === p.id && "bg-[#FFF1EC]")}>
                    <Avatar name={p.name} size={42} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label font-semibold text-[#17153B]">{p.name}</span>
                      <span className="block truncate text-caption text-[#625E75]">{narrow ? `${p.place}, ${p.years} years` : p.why}</span>
                    </span>
                    <FitBadge value={p.fit} />
                  </button>
                </motion.div>
              ) : (
                <motion.div key="doc" className="absolute inset-0 flex flex-col p-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                  <span className="h-2 w-2/3 rounded-full bg-[#17153B]" />
                  <span className="mt-1.5 h-1.5 w-2/5 rounded-full bg-[#cfc7ba]" />
                  {[90, 100, 74, 96, 60, 88].slice(0, narrow ? 4 : 6).map((x, k) => (
                    <span key={k} className="relative mt-2.5 h-1.5 overflow-hidden rounded-full bg-[#E7E0D6]" style={{ width: x + "%" }}>
                      <motion.span className="absolute inset-0 origin-left rounded-full bg-[#FF6B4A]" initial={{ scaleX: 0 }} animate={{ scaleX: phase === 1 && (k + i) % 2 === 0 ? 1 : 0 }} transition={{ duration: 0.4, delay: 0.3 + i * 0.12 + k * 0.08 }} />
                    </span>
                  ))}
                  <span className="mt-auto hidden truncate text-[13px] text-[#625E75] sm:block">{p.file}</span>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.li>
        );
      })}
    </ul>
  );
}

/** Five CVs are read, become people and sort themselves by fit. */
export function PileDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.35 });
  const [run, again] = useState(0);
  const phase = useSequence(3, 1500, seen, run) as PilePhase;
  const [p, pick] = useState<Person>(byFit[0]);
  return (
    <div ref={ref} className="overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-modal">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-8">
        <div>
          <p className="text-title-sm">Frontend Engineer, Dubai</p>
          <p className="text-caption text-muted-foreground" aria-live="polite">
            {["Five CVs received", "Reading each one…", "Five people, in the order they applied", "Sorted by fit"][phase]}
          </p>
        </div>
        <Button variant="secondary" onClick={() => again(run + 1)} disabled={phase < 3}><RotateCcw aria-hidden /> Play again</Button>
      </div>
      <div className="grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="bg-secondary p-4 sm:p-8"><Pile phase={phase} picked={phase === 3 ? p.id : undefined} onPick={pick} /></div>
        <div className="p-5 sm:p-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={p.id} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.22, ease: EASE }}>
              <div className="flex items-center gap-4">
                <Avatar name={p.name} size={56} />
                <div className="min-w-0">
                  <p className="font-display text-title-md">{p.name}</p>
                  <p className="text-body text-muted-foreground">{p.place}, {p.years} years of experience</p>
                </div>
              </div>
              <p className="mt-5 text-body-lg">{p.why}.</p>
              <p className="mb-2 mt-6 text-label font-semibold">What lines up</p>
              <ul className="flex flex-wrap gap-2">{p.has.map((s) => <SkillChip key={s} skill={s} kind="matched" />)}</ul>
              <p className="mb-2 mt-5 text-label font-semibold">Skills to build</p>
              <ul className="flex flex-wrap gap-2">{p.build.map((s) => <SkillChip key={s} skill={s} kind="missing" />)}</ul>
            </motion.div>
          </AnimatePresence>
          <p className="mt-7 border-t border-border pt-4 text-body text-muted-foreground">Choose a person to see why they fit.</p>
        </div>
      </div>
    </div>
  );
}

const JD: (string | { w: string; id: string })[] = [
  "We're hiring a frontend engineer in Dubai to lead our booking pages. You know ",
  { w: "React", id: "React" }, " and ", { w: "TypeScript", id: "TypeScript" },
  " well, and you care about ", { w: "accessibility", id: "Accessibility" },
  ". You write ", { w: "automated tests", id: "Testing" },
  " as a habit. Experience with ", { w: "GraphQL", id: "GraphQL" }, " or a ",
  { w: "design system", id: "Design systems" }, " helps.",
];
const ALL = JD.flatMap((x) => (typeof x === "string" ? [] : [x.id]));

/** Skills lift out of a job description into must-haves and nice-to-haves. */
export function Criteria() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.45 });
  const n = useSequence(ALL.length + 1, 330, seen);
  const [nice, setNice] = useState<string[]>(["GraphQL", "Design systems"]);
  const out = ALL.slice(0, Math.max(0, n - 1));
  const chip = (id: string) => (
    <motion.button
      key={id}
      layoutId={"skill-" + id}
      type="button"
      onClick={() => setNice(nice.includes(id) ? nice.filter((x) => x !== id) : [...nice, id])}
      transition={{ type: "spring", stiffness: 190, damping: 23 }}
      className="h-11 rounded-full bg-[#FF6B4A] px-4 text-label font-semibold text-[#17153B] hover:bg-[#F25F3E]"
      style={{ borderRadius: 999 }}
    >
      {id}
    </motion.button>
  );
  const group = (title: string, ids: string[], text: string) => (
    <div className="min-h-[9.5rem] py-6">
      <p className="text-title-sm">{title}</p>
      <p className="text-body text-muted-foreground">{text}</p>
      <div className="mt-4 flex flex-wrap gap-2">{ids.filter((id) => out.includes(id)).map(chip)}</div>
    </div>
  );
  return (
    <section className="py-20 sm:py-28">
      <div className="container">
        <SectionHead title="Start with the job description you already have">
          Paste it in and Orbit Talent suggests what to look for. Choose a skill to move it between must-have and nice-to-have.
        </SectionHead>
        <LayoutGroup id="criteria">
          <div ref={ref} className="mt-12 grid gap-8 lg:grid-cols-2 lg:gap-16">
            <div className="self-start rounded-lg bg-[#17153B] p-6 text-[#FBF8F4] sm:p-10">
              <p className="text-[clamp(1.15rem,2vw,1.5rem)] leading-[1.65]">
                {JD.map((x, i) =>
                  typeof x === "string" ? x : (
                    <span key={i} className="relative inline-block whitespace-nowrap">
                      {n > 0 && !out.includes(x.id) && <motion.span layoutId={"skill-" + x.id} className="absolute -inset-x-1 inset-y-0.5 bg-[#FF6B4A]" style={{ borderRadius: 8 }} />}
                      <span className={cn("relative transition-colors", n > 0 && !out.includes(x.id) ? "text-[#17153B]" : out.includes(x.id) ? "text-[#FFAA92] underline decoration-[#FF6B4A] decoration-2 underline-offset-[6px]" : "")}>{x.w}</span>
                    </span>
                  )
                )}
              </p>
            </div>
            <div className="divide-y divide-border">
              {group("Must-have", ALL.filter((x) => !nice.includes(x)), "These count most when we work out fit.")}
              {group("Nice-to-have", ALL.filter((x) => nice.includes(x)), "A plus, but not required.")}
            </div>
          </div>
        </LayoutGroup>
      </div>
    </section>
  );
}

const STAGES = ["Screened", "Shortlisted", "Interview scheduled"] as const;

/** Stages people move through, with undo. */
export function Board() {
  const [at, set] = useState<Record<string, number>>({ amira: 1, omar: 0, lina: 0, karim: 0 });
  const [last, setLast] = useState<{ p: Person; from: number } | null>(null);
  const people = byFit.filter((p) => p.id in at);
  const move = (p: Person) => {
    setLast({ p, from: at[p.id] });
    set({ ...at, [p.id]: at[p.id] + 1 });
  };
  return (
    <section className="bg-sage-tint">
      <div className="container py-20 sm:py-28">
        <SectionHead title="Move people forward, and change your mind">
          Every step from new to hired has its place. Move someone with one click and undo it just as fast. Try it here.
        </SectionHead>
        <LayoutGroup id="board">
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {STAGES.map((s, i) => {
              const here = people.filter((p) => at[p.id] === i);
              return (
                <div key={s} className="md:min-h-[18rem]">
                  <p className="flex items-center justify-between border-b-2 border-foreground pb-3 text-title-sm">
                    {s} <span className="tabular text-body font-normal text-muted-foreground">{here.length}</span>
                  </p>
                  <ul className="mt-4 space-y-3">
                    {here.map((p) => (
                      <motion.li key={p.id} layoutId={"card-" + p.id} transition={{ type: "spring", stiffness: 210, damping: 25 }} className="relative z-10 flex items-center gap-3 rounded-lg bg-card p-3 shadow-raised" style={{ borderRadius: 14 }}>
                        <Avatar name={p.name} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-label font-semibold">{p.name}</span>
                          <span className="block text-caption text-muted-foreground">{p.fit} out of 100</span>
                        </span>
                        {i < 2 && (
                          <Button size="icon" variant="ghost" aria-label={`Move ${p.name} to ${STAGES[i + 1]}`} title={`Move to ${STAGES[i + 1]}`} onClick={() => move(p)}>
                            <ArrowRight aria-hidden />
                          </Button>
                        )}
                      </motion.li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </LayoutGroup>
        <div className="mt-6 flex min-h-[52px] items-center" role="status">
          <AnimatePresence mode="wait">
            {last && (
              <motion.div key={last.p.id + last.from} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="flex items-center gap-3 rounded-lg bg-foreground py-1 pl-5 pr-2 text-background">
                <span className="text-body">Moved {first(last.p.name)} to {STAGES[last.from + 1]}</span>
                <button type="button" className="flex h-11 items-center gap-2 rounded-md px-3 text-label font-semibold hover:bg-background/15 focus-visible:outline-background" onClick={() => { set({ ...at, [last.p.id]: last.from }); setLast(null); }}>
                  <Undo2 className="h-4 w-4" aria-hidden /> Undo
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

function Rules() {
  const [on, set] = useState(true);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4 rounded-lg border border-border bg-card p-5">
        <p className="flex-1 text-body-lg">If <b className="font-semibold">overall fit</b> is at least <b className="font-semibold">80</b>, <b className="font-semibold">shortlist</b>.</p>
        <button type="button" role="switch" aria-checked={on} aria-label="Shortlist strong fits" onClick={() => set(!on)} className="flex h-11 shrink-0 items-center">
          <span className={cn("flex h-8 w-14 items-center rounded-full p-1 transition-colors duration-base", on ? "justify-end bg-sage" : "justify-start bg-input")}>
            <motion.span layout className="h-6 w-6 rounded-full bg-white shadow-sm" transition={{ type: "spring", stiffness: 500, damping: 34 }} />
          </span>
        </button>
      </div>
      <ul className="divide-y divide-border">
        {byFit.slice(0, 4).map((p) => (
          <li key={p.id} className="flex min-h-[56px] items-center gap-3 py-2">
            <Avatar name={p.name} size={36} />
            <span className="flex-1 text-label">{p.name}</span>
            <span className={cn("rounded-full px-3 py-1 text-caption font-semibold transition-colors duration-gentle", on && p.fit >= 80 ? "bg-sage-tint text-sage-foreground" : "bg-muted text-foreground")}>
              {on && p.fit >= 80 ? "Shortlisted by rule" : "Screened"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Finder() {
  const [min, set] = useState(65);
  const list = byFit.filter((p) => p.fit >= min);
  return (
    <div>
      <p className="flex h-14 items-center gap-3 rounded-lg border border-input bg-card px-4 text-body-lg"><Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden /> React, accessibility</p>
      <div role="group" aria-label="Fit" className="mt-4 flex flex-wrap gap-2">
        {([[0, "Any fit"], [45, "Partial or better"], [65, "Good or better"], [80, "Strong"]] as const).map(([v, t]) => (
          <button key={v} type="button" aria-pressed={min === v} onClick={() => set(v)} className={cn("h-11 rounded-full border px-4 text-label", min === v ? "border-transparent bg-foreground text-background" : "border-input hover:border-foreground")}>{t}</button>
        ))}
      </div>
      <ul className="mt-4">
        <AnimatePresence initial={false}>
          {list.map((p) => (
            <motion.li key={p.id} initial={{ height: 0, opacity: 0 }} animate={{ height: 60, opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="flex items-center gap-3 overflow-hidden">
              <Avatar name={p.name} size={36} /><span className="flex-1 truncate text-label">{p.name}</span><FitBadge value={p.fit} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function CompareTwo() {
  const two = byFit.slice(0, 2);
  const skills = ["React", "TypeScript", "Accessibility", "Testing", "Design systems"];
  return (
    <div className="grid grid-cols-2 gap-x-5 sm:gap-x-10">
      {two.map((p, k) => (
        <div key={p.id}>
          <Avatar name={p.name} size={52} />
          <p className="mt-3 text-title-sm">{p.name}</p>
          <p className="text-body text-muted-foreground">{p.years} years, {p.place}</p>
          <ul className="mt-5 space-y-2">
            {skills.map((s, i) => {
              const has = p.has.includes(s);
              return (
                <li key={s} className="text-caption">
                  <span className="block">{s}<span className="sr-only">{has ? ": shown in the CV" : ": not found"}</span></span>
                  <span className="mt-1 block h-2 overflow-hidden rounded-full bg-muted">
                    <motion.span className="block h-full origin-left rounded-full bg-primary-strong" initial={{ scaleX: 0 }} animate={{ scaleX: has ? 1 : 0.04 }} transition={{ duration: 0.7, delay: 0.1 * i + k * 0.05, ease: EASE }} />
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Insight() {
  const skills = ["GraphQL", "Accessibility", "Design systems", "TypeScript"].map((s) => ({ s, n: PEOPLE.filter((p) => p.has.includes(s)).length }));
  return (
    <div>
      <p className="font-display text-title-md">Skills that are hard to find</p>
      <p className="mt-1 text-body text-muted-foreground">Among the five people who applied for this role</p>
      <ul className="mt-6 space-y-5">
        {skills.sort((a, b) => a.n - b.n).map((x, i) => (
          <li key={x.s}>
            <p className="flex justify-between text-label"><span>{x.s}</span><span className="tabular text-muted-foreground">{x.n} of 5</span></p>
            <div className="mt-2 flex gap-1.5" aria-hidden>
              {[0, 1, 2, 3, 4].map((k) => (
                <motion.span key={k} className={cn("h-5 flex-1 rounded-[4px]", k < x.n ? "bg-lavender" : "bg-muted")} initial={{ scaleY: 0.2 }} animate={{ scaleY: 1 }} transition={{ duration: 0.45, delay: i * 0.07 + k * 0.05, ease: EASE }} />
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ExportCsv() {
  const toast = useToast();
  return (
    <div>
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <table className="w-full text-left text-caption">
          <thead className="bg-secondary"><tr>{["Name", "Place", "Years", "Fit"].map((h) => <th key={h} className="px-3 py-3 font-semibold sm:px-4">{h}</th>)}</tr></thead>
          <tbody>
            {byFit.map((p, i) => (
              <motion.tr key={p.id} className="border-t border-border" initial={{ opacity: 0.2, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, delay: i * 0.07, ease: EASE }}>
                <td className="px-3 py-3 sm:px-4">{p.name}</td><td className="px-3 py-3 sm:px-4">{p.place}</td><td className="tabular px-3 py-3 sm:px-4">{p.years}</td><td className="tabular px-3 py-3 sm:px-4">{p.fit}</td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button variant="secondary" className="mt-5" onClick={() => toast({ tone: "info", message: "This is an example. With your own list, this downloads a CSV file you can open in Excel or Sheets." })}><Download aria-hidden /> Export to CSV</Button>
    </div>
  );
}

const TOOLS: { id: string; title: string; text: string; view: () => ReactNode }[] = [
  { id: "rules", title: "Rules", text: "Let clear cases move on their own. Switch a rule off and nothing moves without you.", view: Rules },
  { id: "search", title: "Search", text: "Find people across your roles by skill, place, experience or fit.", view: Finder },
  { id: "compare", title: "Compare", text: "Put two to four people side by side.", view: CompareTwo },
  { id: "insights", title: "Insights", text: "See which skills are hard to find and how people move through your process.", view: Insight },
  { id: "export", title: "Export", text: "Take your list with you as a spreadsheet file.", view: ExportCsv },
];

/** Rules, search, compare, insights and export, each with a small working picture. */
export function Toolbox() {
  const [i, set] = useState(0);
  const View = TOOLS[i].view;
  const panel = (
    <div className="rounded-xl bg-secondary p-5 sm:p-10 lg:min-h-[480px]">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={TOOLS[i].id} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.24, ease: EASE }}>
          <View />
        </motion.div>
      </AnimatePresence>
    </div>
  );
  return (
    <section className="container py-20 sm:py-28">
      <SectionHead title="Everything else you need to decide" />
      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
        <ul>
          {TOOLS.map((t, k) => (
            <li key={t.id} className="border-b border-border">
              <button type="button" aria-expanded={k === i} onClick={() => set(k)} className="relative w-full py-4 pl-8 text-left">
                {k === i && <motion.span layoutId="tool-core" className="absolute left-1 top-[1.6rem] h-3 w-3 rounded-full bg-primary" transition={{ type: "spring", stiffness: 260, damping: 26 }} />}
                <span className={cn("block font-display text-title-md transition-colors", k === i ? "text-foreground" : "text-muted-foreground")}>{t.title}</span>
                <span className="mt-1 block text-body text-muted-foreground">{t.text}</span>
              </button>
              {k === i && <div className="pb-6 lg:hidden">{panel}</div>}
            </li>
          ))}
        </ul>
        <div className="hidden lg:block">{panel}</div>
      </div>
    </section>
  );
}

