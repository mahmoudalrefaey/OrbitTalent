import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useNavigationType, useParams } from "react-router";
import { ArrowLeft, ChevronDown, ChevronRight, type LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { setFolded, useArrangement, useFolded } from "@/lib/prefs";
import { cn } from "@/lib/utils";

/** The categories, in order. The keys are saved on the device when someone folds one away. */
const CATEGORIES = { you: "You", app: "Orbit Talent", data: "Your data" };
type CategoryId = keyof typeof CATEGORIES;
const CATEGORY_IDS = Object.keys(CATEGORIES) as CategoryId[];

export interface Section {
  /** Also the end of its address, such as /me/settings/security. */
  id: string;
  title: string;
  icon: LucideIcon;
  category: CategoryId;
  about: ReactNode;
  /** What it's set to now, in a few words, for layouts that show a section closed. */
  gist: string;
  body: ReactNode;
  /** What its tile shows in Slim side, if more than the gist. */
  glance?: ReactNode;
  /** The whole tile in Slim side, for the one at the top. */
  tile?: ReactNode;
}

interface ViewProps {
  base: string;
  sections: Section[];
  open?: string;
}

/**
 * Settings, arranged to go with the layout someone chose: cards (Top bar and Side menu), tiles
 * that open a page each (Slim side) or rows that open in place (Floating bar, and every phone).
 * Every section has its own address in all of them.
 */
export function SettingsPage({ base, sections }: { base: string; sections: Section[] }) {
  const { section: open } = useParams();
  const { key } = useLocation();
  const layout = useArrangement();
  const category = sections.find((s) => s.id === open)?.category;

  // A section that's asked for by its address is never inside a category that's folded away.
  useEffect(() => {
    if (category) setFolded(category, false);
  }, [category, key]);

  if (open && !category) return <Navigate to={base} replace />;
  const view = { base, sections, open };
  if (layout === "slim") return <Tiles {...view} />;
  if (layout === "floating") return <Rows {...view} />;
  return <Cards {...view} jump={layout === "top"} />;
}

const Title = () => <h1 className="text-title-lg text-foreground">Settings</h1>;

function Category({ id, sections, children }: { id: CategoryId; sections: Section[]; children: (mine: Section[]) => ReactNode }) {
  const folded = useFolded().includes(id);
  const region = useId();
  const mine = sections.filter((s) => s.category === id);
  return (
    <div>
      <h2 className="font-sans">
        <button
          type="button"
          aria-expanded={!folded}
          aria-controls={region}
          onClick={() => setFolded(id, !folded)}
          className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 text-left text-title-sm text-foreground transition-colors duration-quick hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-base", folded && "-rotate-90")} aria-hidden />
          {CATEGORIES[id]}
          {folded && (
            <span aria-hidden className="ml-2 min-w-0 truncate text-body font-normal text-muted-foreground">
              {mine.map((s) => s.title).join(", ")}
            </span>
          )}
        </button>
      </h2>
      <div id={region} hidden={folded} className="pt-2">
        {children(mine)}
      </div>
    </div>
  );
}

/** Brings the section in the address into view: at once when the page opens, gently after that. */
function useShown(open: string | undefined, block: ScrollLogicalPosition) {
  const { key } = useLocation();
  const how = useNavigationType();
  useEffect(() => {
    if (!open) return;
    // After the category has unfolded and the page has gone to its top.
    const frame = requestAnimationFrame(() => {
      const el = document.getElementById(open);
      const gentle = how !== "POP" && !matchMedia("(prefers-reduced-motion: reduce)").matches;
      el?.scrollIntoView({ block, behavior: gentle ? "smooth" : "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, key, how, block]);
}

/* ------------------------------------------------------------------ Side menu and Top bar */

function Cards({ base, sections, open, jump }: ViewProps & { jump: boolean }) {
  useShown(open, "start");
  return (
    <div className={jump ? "mx-auto max-w-[800px]" : "max-w-[720px]"}>
      <Title />
      {jump && <JumpLinks base={base} sections={sections} open={open} />}
      <div className="mt-4 space-y-6">
        {CATEGORY_IDS.map((c) => (
          <Category key={c} id={c} sections={sections}>
            {(mine) => (
              <div className="space-y-4">
                {mine.map((s) => (
                  <section
                    key={s.id}
                    id={s.id}
                    aria-labelledby={`${s.id}-h`}
                    className={cn("rounded-lg border border-border bg-card p-5 sm:p-6", jump ? "scroll-mt-[calc(var(--bar-h)+4rem)]" : "scroll-mt-[calc(var(--bar-h)+1rem)]")}
                  >
                    <h3 id={`${s.id}-h`} className="font-sans text-title-sm text-foreground">{s.title}</h3>
                    <p className="mb-5 mt-1 max-w-prose text-body text-muted-foreground">{s.about}</p>
                    {s.body}
                  </section>
                ))}
              </div>
            )}
          </Category>
        ))}
      </div>
    </div>
  );
}

/** Links to each card. The one being read is marked. */
function JumpLinks({ base, sections, open }: ViewProps) {
  const { key } = useLocation();
  const folded = useFolded();
  // What scrolling found since the last press. A pressed link stays marked until the person
  // scrolls: the last cards never reach the top.
  const [read, setRead] = useState<{ key: string; id: string } | null>(null);
  const here = read?.key === key ? read.id : (open ?? sections[0].id);
  const picked = useRef(false);
  const bar = useRef<HTMLElement>(null);

  useEffect(() => {
    picked.current = !!open;
  }, [open, key]);

  useEffect(() => {
    const visible = sections.filter((s) => !folded.includes(s.category));
    const free = () => { picked.current = false; };
    const look = () => {
      if (picked.current || !visible.length) return;
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
      const passed = (s: Section) => (document.getElementById(s.id)?.getBoundingClientRect().top ?? Infinity) < 200;
      const at = atEnd ? visible[visible.length - 1] : ([...visible].reverse().find(passed) ?? visible[0]);
      setRead({ key, id: at.id });
    };
    const moves = ["wheel", "touchmove", "keydown", "mousedown"];
    addEventListener("scroll", look, { passive: true });
    for (const m of moves) addEventListener(m, free, { passive: true });
    return () => {
      removeEventListener("scroll", look);
      for (const m of moves) removeEventListener(m, free);
    };
  }, [sections, folded, key]);

  useEffect(() => {
    const nav = bar.current, link = nav?.querySelector<HTMLElement>("[aria-current]");
    if (nav && link) nav.scrollTo({ left: link.offsetLeft - (nav.clientWidth - link.clientWidth) / 2 });
  }, [here]);

  return (
    <nav
      ref={bar}
      aria-label="Settings sections"
      className="sticky top-[var(--bar-h)] z-10 -mx-4 mt-2 flex overflow-x-auto border-b border-border bg-background px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"
    >
      {sections.map((s) => (
        <Link
          key={s.id}
          to={`${base}/${s.id}`}
          replace
          aria-current={here === s.id ? "location" : undefined}
          className={cn(
            "flex min-h-12 shrink-0 items-center border-b-2 px-3 text-label focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            here === s.id ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          {s.title}
        </Link>
      ))}
    </nav>
  );
}

/* ------------------------------------------------------------------ Slim side */

function Tiles({ base, sections, open }: ViewProps) {
  const one = sections.find((s) => s.id === open);
  if (one) return <OnePage base={base} section={one} />;
  return (
    <div className="mx-auto max-w-[960px]">
      <Title />
      <div className="mt-3 space-y-5">
        {CATEGORY_IDS.map((c) => (
          <Category key={c} id={c} sections={sections}>
            {(mine) => (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {mine.map((s) => (
                  <Tile key={s.id} base={base} section={s} />
                ))}
              </div>
            )}
          </Category>
        ))}
      </div>
    </div>
  );
}

function Tile({ base, section: s }: { base: string; section: Section }) {
  const go = <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-quick group-hover:translate-x-0.5" aria-hidden />;
  return (
    <Link
      to={`${base}/${s.id}`}
      className={cn(
        "group flex items-start gap-4 rounded-xl border p-5 text-left transition-shadow duration-quick hover:shadow-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-6",
        s.tile ? "items-center border-transparent bg-accent md:col-span-2" : "border-border bg-card"
      )}
    >
      {s.tile ?? (
        <>
          <s.icon className="h-6 w-6 shrink-0 text-muted-foreground" strokeWidth={1.6} aria-hidden />
          <div className="min-w-0 flex-1">
            <h3 className="font-sans text-title-sm text-foreground">{s.title}</h3>
            <p className="text-body text-muted-foreground">{s.gist}</p>
            {s.glance && <div className="mt-4">{s.glance}</div>}
          </div>
        </>
      )}
      {go}
    </Link>
  );
}

function OnePage({ base, section: s }: { base: string; section: Section }) {
  return (
    <div className="mx-auto max-w-[800px]">
      <Link to={base} className={cn(buttonVariants({ variant: "ghost" }), "-ml-3 px-3")}>
        <ArrowLeft aria-hidden /> All settings
      </Link>
      <h1 className="mt-2 text-title-lg text-foreground">{s.title}</h1>
      <p className="mb-5 mt-1.5 max-w-prose text-body text-muted-foreground">{s.about}</p>
      <div className="rounded-xl border border-border bg-card p-5 sm:p-7">{s.body}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ Floating bar */

function Rows({ base, sections, open }: ViewProps) {
  const nav = useNavigate();
  useShown(open, "nearest");
  return (
    <div className="mx-auto max-w-[760px]">
      <Title />
      <div className="mt-4 space-y-6">
        {CATEGORY_IDS.map((c) => (
          <Category key={c} id={c} sections={sections}>
            {(mine) => (
              <div className="divide-y divide-border border-y border-border">
                {mine.map((s) => {
                  const isOpen = open === s.id;
                  return (
                    <div key={s.id} id={s.id} className="scroll-mb-24 scroll-mt-[calc(var(--bar-h)+1rem)]">
                      <h3 className="font-sans">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={`${s.id}-in`}
                          onClick={() => nav(isOpen ? base : `${base}/${s.id}`, { replace: true })}
                          className="flex min-h-[68px] w-full items-center gap-4 rounded-md py-3 text-left transition-colors duration-quick hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3"
                        >
                          <s.icon className="h-[22px] w-[22px] shrink-0 text-muted-foreground" strokeWidth={1.7} aria-hidden />
                          <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
                            <span className="block w-36 shrink-0 text-body font-semibold text-foreground">{s.title}</span>
                            {!isOpen && <span className="block truncate text-body font-normal text-muted-foreground">{s.gist}</span>}
                          </span>
                          <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-base", isOpen && "rotate-180")} aria-hidden />
                        </button>
                      </h3>
                      <div id={`${s.id}-in`} hidden={!isOpen} className="pb-7 pt-1 sm:pl-[50px] sm:pr-3">
                        {isOpen && (
                          <>
                            <p className="mb-5 max-w-prose text-body text-muted-foreground">{s.about}</p>
                            {s.body}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Category>
        ))}
      </div>
    </div>
  );
}
