import { useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "framer-motion";
import { Check, FileText, Lock, Plus, ShieldAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FIT_LABEL, OrbitRing, fitBand } from "@/components/fit";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/toast";
import { CV, JOBS, cvText } from "./examples";
import { EASE, useCalm, useSequence } from "./motion";
import { SectionHead, SignUpLink } from "./page-parts";
import { picture } from "@/pages/coach/cv-maker/model";

/** The example CV on white paper. `hot` lines get highlighted; `text` replaces lines. */
function CvPaper({ hot = [], text = {}, scan = false, className }: {
  hot?: string[];
  text?: Record<string, string>;
  scan?: boolean;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label="Example CV of Amira Haddad, frontend engineer in Cairo"
      className={cn("relative overflow-hidden rounded-[4px] bg-white px-6 py-6 text-[13px] leading-[1.5] text-[#2E2B45] shadow-overlay", className)}
    >
      <p className="font-display text-[21px] font-semibold leading-tight text-[#17153B]">Amira Haddad</p>
      <p className="mb-3 text-[#625E75]">Cairo, Egypt</p>
      {CV.map((l) =>
        l.h ? (
          <p key={l.id} className="mb-1 mt-3 font-semibold text-[#17153B]">{l.h}</p>
        ) : (
          <p key={l.id} className="relative py-[2px]">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={text[l.id] ?? l.t}
                className="block"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.35, ease: EASE }}
              >
                <span className="cv-mark" data-on={hot.includes(l.id)}>
                  {text[l.id] ?? l.t}
                </span>
              </motion.span>
            </AnimatePresence>
          </p>
        )
      )}
      {scan && (
        <motion.span
          aria-hidden
          className="absolute inset-x-0 top-0 h-16 border-b-2 border-[#FF6B4A] bg-gradient-to-b from-transparent to-[#FF6B4A]/15"
          initial={{ y: -64 }}
          animate={{ y: 420 }}
          transition={{ duration: 2.2, ease: "linear" }}
        />
      )}
    </div>
  );
}

/** One example CV checked against three example jobs, requirement by requirement. */
export function FitCheck() {
  const [j, setJ] = useState(0);
  const [pick, setPick] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.25 });
  const job = JOBS[j];
  const n = job.reqs.length;
  const step = useSequence(n + 1, 430, seen, j);
  const done = step > n;
  const found = job.reqs.slice(0, step).flatMap((r) => (r.ev ? [r.ev] : []));

  return (
    <div ref={ref} className="grid overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-modal lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <div className="hidden items-center bg-secondary p-6 sm:flex lg:p-8">
        <CvPaper key={job.id} hot={pick ? [pick] : found} scan={seen && !done} className="mx-auto w-full max-w-[430px] py-8 lg:-rotate-1" />
      </div>
      <div className="flex flex-col p-5 sm:p-8">
        <div role="group" aria-label="Choose an example job" className="flex flex-wrap gap-2">
          {JOBS.map((x, i) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={i === j}
              onClick={() => { setJ(i); setPick(null); }}
              className={cn(
                "relative h-11 rounded-full border px-4 text-label transition-colors duration-base",
                i === j ? "border-transparent text-[#FBF8F4]" : "border-input text-copy hover:border-foreground"
              )}
            >
              {i === j && <motion.span layoutId="job-pill" className="absolute inset-0 rounded-full bg-[#17153B] dark:bg-[#3a3570]" transition={{ type: "spring", stiffness: 300, damping: 30 }} />}
              <span className="relative">{x.title}, {x.place}</span>
            </button>
          ))}
        </div>

        <div className="mt-6 flex items-center gap-5">
          <OrbitRing value={(job.fit * Math.min(step, n)) / n} size={92}>
            <motion.span className="block h-5 w-5 rounded-full bg-primary" animate={done ? { scale: [1, 1.5, 1] } : { scale: 1 }} transition={{ duration: 0.5 }} />
          </OrbitRing>
          <div aria-live="polite" className="min-h-[4.5rem]">
            <p className="font-display text-title-lg">{done ? FIT_LABEL[fitBand(job.fit)] : "Reading the CV…"}</p>
            <p className="mt-1 max-w-[34ch] text-body text-muted-foreground">
              {done ? `${job.fit} out of 100. ${job.verdict}` : "Looking for proof of each requirement."}
            </p>
          </div>
        </div>

        <ul className="mt-5 divide-y divide-border border-t border-border">
          {job.reqs.map((r, i) => {
            const on = step > i;
            return (
              <li key={r.need}>
                <button
                  type="button"
                  disabled={!r.ev}
                  aria-pressed={r.ev ? pick === r.ev : undefined}
                  onClick={() => setPick(pick === r.ev ? null : r.ev!)}
                  className={cn("flex w-full items-start gap-3 py-3 text-left", r.ev && "hover:bg-secondary/60", pick === r.ev && r.ev && "bg-primary-tint")}
                >
                  <motion.span
                    className={cn(
                      "mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors duration-gentle",
                      !on ? "bg-muted text-muted" : r.ev ? "bg-sage-tint text-sage-foreground" : "border border-dashed border-input text-copy"
                    )}
                    animate={{ scale: on ? [0.6, 1.2, 1] : 1 }}
                    transition={{ duration: 0.4 }}
                  >
                    {r.ev ? <Check className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
                  </motion.span>
                  <span className="min-w-0">
                    <span className="block text-label font-semibold">{r.need}</span>
                    <span className="block text-caption text-muted-foreground">
                      {r.ev ? <>From the CV: “{cvText(r.ev)}”</> : r.gap}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

const ROUGH = "i was answering customers and solve problems, also trained new people";
const BETTER = ["Answered customers and solved their problems", "Trained new team members"];

/** Making a CV from scratch: rough words in, a finished page out. */
export function MakeCv() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.35 });
  const step = useSequence(3, 550, seen);
  return (
    <section className="pt-20 sm:pt-28">
      <div className="container grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
        <div>
          <SectionHead title="No CV yet? Make one here, free">
            Write it your way. We improve the wording and give you a professional design that hiring software (ATS) can read.
          </SectionHead>
          <div ref={ref} className="mt-8 max-w-xl">
            <p className="text-label text-muted-foreground">You write</p>
            <p className="mt-1.5 rounded-md bg-secondary px-4 py-3 text-body-lg text-copy">{ROUGH}</p>
            <p className="mt-5 text-label text-muted-foreground">Your CV says</p>
            <ul className="mt-1.5 list-disc space-y-1 rounded-md border border-foreground bg-card py-3 pl-9 pr-4 text-body-lg font-medium marker:text-primary">
              {BETTER.map((line, i) => (
                <motion.li key={line} initial={false} animate={{ opacity: step > i ? 1 : 0, y: step > i ? 0 : 10 }} transition={{ duration: 0.45, ease: EASE }}>
                  {line}
                </motion.li>
              ))}
            </ul>
            <p className="mt-3 text-caption text-muted-foreground">AI must not add anything you didn&apos;t write. You read every part and choose the words.</p>
          </div>
          <SignUpLink side="seeker" className="mt-8">
            Make my CV free
          </SignUpLink>
        </div>
        <div className="relative mx-auto flex w-full max-w-[520px] items-center justify-center py-6">
          {(["classic", "modern", "tech"] as const).map((design, i) => (
            <motion.img
              key={design}
              src={picture(design, "en")}
              alt={i === 1 ? "A CV in the Modern design, one of six" : ""}
              width={360}
              height={509}
              loading="lazy"
              className={cn("h-auto rounded-sm border border-border bg-white shadow-overlay", i === 1 ? "z-10 w-[54%]" : "w-[42%]", i === 0 && "-mr-[18%]", i === 2 && "-ml-[18%]")}
              initial={false}
              animate={{ rotate: seen ? (i - 1) * 5 : 0 }}
              transition={{ type: "spring", stiffness: 90, damping: 16 }}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

const EDITS = [
  { id: "booking", to: "Built an accessible booking flow that works by keyboard and screen reader", why: "The job asks for accessibility by name." },
  { id: "components", to: "Built the shared component library used by three product teams", why: "Uses the job's own words for work you already did." },
  { id: "checkout", to: "Cut checkout load time by 40% with React and TypeScript", why: "", problem: "Adds numbers or dates your CV doesn't contain: 40%." },
] as { id: string; to: string; why: string; problem?: string }[];

/** Suggested edits to accept or reject, with the result shown on the CV. */
export function Tailor() {
  const toast = useToast();
  const [state, set] = useState<Record<string, "accepted" | "rejected" | undefined>>({ booking: "accepted" });
  const [view, setView] = useState<"now" | "new">("new");
  const accepted = EDITS.filter((e) => state[e.id] === "accepted");
  const text = view === "new" ? Object.fromEntries(accepted.map((e) => [e.id, e.to])) : {};
  return (
    <section className="py-20 sm:py-28">
      <div className="container">
        <SectionHead title="Better wording for what you've already done">
          Orbit Talent suggests edits line by line, in your own file and your own layout. You accept, reject or reword each one. Try it on this CV.
        </SectionHead>
        <div className="mt-12 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
          <div className="lg:sticky lg:top-24">
            <div role="group" aria-label="Version of the CV" className="mb-5 inline-flex rounded-full border border-border bg-card p-1">
              {(["now", "new"] as const).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cn("relative h-10 rounded-full px-4 text-label", view === v ? "text-primary-foreground" : "text-muted-foreground")}>
                  {view === v && <motion.span layoutId="cv-view" className="absolute inset-0 rounded-full bg-primary" transition={{ type: "spring", stiffness: 320, damping: 32 }} />}
                  <span className="relative">{v === "now" ? "Your CV now" : "With accepted changes"}</span>
                </button>
              ))}
            </div>
            <CvPaper text={text} hot={view === "new" ? accepted.map((e) => e.id) : []} />
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {["PDF", "Word"].map((f) => (
                <Button key={f} variant="secondary" onClick={() => toast({ tone: "info", message: `This is an example. With your own CV, this downloads ${f === "PDF" ? "a PDF" : "a Word file"} with the changes you accepted.` })}>
                  <FileText aria-hidden /> Export as {f}
                </Button>
              ))}
            </div>
          </div>
          <ol className="space-y-5" aria-label="Suggested changes">
            {EDITS.map((e) => {
              const s = state[e.id];
              return (
                <li key={e.id} className={cn("rounded-lg border bg-card p-5 transition-colors duration-gentle sm:p-6", e.problem ? "border-danger/40" : s === "accepted" ? "border-sage" : "border-border")}>
                  <p className={cn("text-body text-muted-foreground transition-opacity", s === "rejected" ? "" : "line-through decoration-muted-foreground/60")}>{cvText(e.id)}</p>
                  <p className={cn("mt-2 text-body-lg font-medium", (e.problem || s === "rejected") && "text-muted-foreground line-through")}>{e.to}</p>
                  {e.problem ? (
                    <motion.div
                      className="mt-4 flex items-start gap-3 rounded-md bg-danger-tint p-4 text-danger"
                      initial={{ rotate: 0 }}
                      whileInView={{ rotate: [0, -1.4, 1.2, -0.6, 0] }}
                      viewport={{ once: true, amount: 1 }}
                      transition={{ duration: 0.5, delay: 0.2 }}
                    >
                      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                      <div>
                        <p className="text-label font-semibold">Can't apply</p>
                        <p className="text-body">{e.problem}</p>
                      </div>
                    </motion.div>
                  ) : (
                    <>
                      <p className="mt-3 text-caption text-muted-foreground"><span className="font-semibold text-foreground">Why: </span>{e.why}</p>
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <Button size="default" variant={s === "accepted" ? "secondary" : "default"} aria-pressed={s === "accepted"} onClick={() => { set({ ...state, [e.id]: s === "accepted" ? undefined : "accepted" }); setView("new"); }}>
                          <Check aria-hidden /> {s === "accepted" ? "Accepted" : "Accept"}
                        </Button>
                        <Button variant="ghost" aria-pressed={s === "rejected"} onClick={() => set({ ...state, [e.id]: s === "rejected" ? undefined : "rejected" })}>
                          <X aria-hidden /> {s === "rejected" ? "Rejected" : "Reject"}
                        </Button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}

export function FreeAndPrivate() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.4 });
  const on = useSequence(8, 110, seen);
  return (
    <section className="bg-accent text-foreground">
      <div className="container grid gap-14 py-20 sm:py-28 lg:grid-cols-2 lg:gap-20">
        <div ref={ref}>
          <SectionHead title="Free, every month" />
          <div className="mt-8 space-y-8">
            <div>
              <div className="flex flex-wrap gap-3" aria-hidden>
                {[0, 1, 2, 3, 4].map((i) => <OrbitRing key={i} value={on > i ? 100 : 0} size={52}><span className="block h-3 w-3 rounded-full bg-primary" /></OrbitRing>)}
              </div>
              <p className="mt-3 text-title-sm">5 fit checks</p>
            </div>
            <div>
              <div className="flex flex-wrap gap-3" aria-hidden>
                {[0, 1, 2].map((i) => (
                  <motion.span key={i} className="flex h-[68px] w-[52px] flex-col gap-1.5 rounded-[4px] bg-white p-2.5 shadow-raised" animate={{ rotate: on > 5 + i ? (i - 1) * 4 : 0, y: on > 5 + i ? [0, -10, 0] : 0 }} transition={{ duration: 0.5, ease: EASE }}>
                    <span className="h-1.5 w-full rounded-full bg-[#17153B]" />
                    <span className="h-1.5 w-3/4 rounded-full bg-[#E7E0D6]" />
                    <span className="h-1.5 w-full rounded-full bg-[#FF6B4A]" />
                    <span className="h-1.5 w-2/3 rounded-full bg-[#E7E0D6]" />
                  </motion.span>
                ))}
              </div>
              <p className="mt-3 text-title-sm">3 tailored CVs</p>
            </div>
            <p className="max-w-[40ch] text-body-lg text-muted-foreground">
              And better wording for your new CV, 10 times a month. Make and download as many CVs as you like.
            </p>
          </div>
        </div>
        <PrivateCv />
      </div>
    </section>
  );
}

function PrivateCv() {
  const calm = useCalm();
  return (
    <div className="flex flex-col">
      <SectionHead title="Your CV stays yours">
        No employer can see the CVs you upload. Keep up to ten, as PDF or Word, and delete any of them whenever you like.
      </SectionHead>
      <div className="relative mt-8 h-44 overflow-hidden rounded-lg bg-[#17153B]" aria-hidden>
        <motion.div
          className="absolute left-1/2 top-6 -ml-14 h-56 w-28 rounded-[4px] bg-white p-3"
          initial={{ y: -20 }}
          whileInView={calm ? { y: 60 } : { y: [-20, 14, 60] }}
          viewport={{ once: true, amount: 0.8 }}
          transition={{ duration: 1.2, ease: EASE, delay: 0.3 }}
        >
          <span className="block h-2 w-16 rounded-full bg-[#17153B]" />
          {[1, 2, 3].map((i) => <span key={i} className="mt-2 block h-1.5 rounded-full bg-[#E7E0D6]" />)}
        </motion.div>
        <div className="absolute inset-x-0 bottom-0 flex h-[84px] items-center justify-center gap-3 bg-[#FF6B4A] text-[#17153B]">
          <Lock className="h-6 w-6" />
          <span className="text-title-sm">Only you</span>
        </div>
      </div>
    </div>
  );
}

