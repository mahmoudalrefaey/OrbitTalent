import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { animate, motion, useAnimationFrame, useMotionValue, useTransform, type MotionValue } from "framer-motion";
import { AppWindow, ArrowRight, Check, Database, PenTool, Server, Smartphone, type LucideIcon } from "lucide-react";
import { Link } from "react-router";
import { Avatar } from "@/components/avatar";
import { CORAL, CREAM, EASE, INK, useCalm, useSteadySize } from "@/components/marketing/motion";
import { OrbitMark } from "@/components/marketing/orbit-mark";
import { SIDE_PATH, isPlainClick, preload, useTravel, type Side } from "@/components/marketing/travel";
import { usePageMeta } from "@/lib/page-meta";
import { cn } from "@/lib/utils";

/** What travels round the orbit: a job on one side of the line, a person on the other. `at` is a share of the circle. */
const PAIRS: { job: string; short: string; who: string; at: number; icon: LucideIcon }[] = [
  { job: "Frontend Engineer", short: "Frontend", who: "Amira Haddad", at: 0, icon: AppWindow },
  { job: "Data Engineer", short: "Data", who: "Karim Nabil", at: 0.2, icon: Database },
  { job: "UX Designer", short: "Design", who: "Lina Farouk", at: 0.4, icon: PenTool },
  { job: "DevOps Engineer", short: "DevOps", who: "Youssef Adel", at: 0.6, icon: Server },
  { job: "Mobile Engineer", short: "Mobile", who: "Omar Nasser", at: 0.8, icon: Smartphone },
];

const DOOR: Record<Side, { title: string; text: string; link: string; more: string[] }> = {
  seeker: {
    title: "I'm looking for a job",
    text: "See how your CV fits a job, with proof, before you apply.",
    link: "For job seekers",
    more: ["Every requirement checked against your CV", "Better wording, never invented experience", "Free, and your CVs stay private"],
  },
  hiring: {
    title: "I'm hiring",
    text: "Turn a pile of CVs into people, sorted by fit, with reasons.",
    link: "For hiring teams",
    more: ["Criteria suggested from your job description", "A reason behind every fit", "One click forward, one click to undo"],
  },
};

const TURN = Math.PI * 2;
const DEGREES = 360 / TURN;

/** Sizes both scenes share, so the orbit stays put while the line sweeps across it. */
interface Stage {
  radius: number;
  /** Height of the orbit's centre, as a share of the page. */
  centre: number;
  /** Smaller pills with short names, for narrow screens. */
  compact: boolean;
  pillScale: number;
}

function Pill({ pair, order, side, stage, angle }: { pair: (typeof PAIRS)[number]; order: number; side: Side; stage: Stage; angle: MotionValue<number> }) {
  const calm = useCalm();
  const { radius, compact, pillScale } = stage;
  const x = useTransform(angle, (a) => Math.cos(a + pair.at * TURN) * radius);
  const y = useTransform(angle, (a) => Math.sin(a + pair.at * TURN) * radius);
  const person = side === "hiring";
  const icon = compact ? 32 : 40;
  return (
    // Its own layer, so the text slides smoothly instead of jumping between whole pixels. Don't do this
    // to the parts that rotate: a rotated layer gets rough edges.
    <motion.div className="absolute left-0 top-0 will-change-transform" style={{ x, y }}>
      <div className="w-max -translate-x-1/2 -translate-y-1/2">
        <motion.div
          initial={calm ? false : { scale: 0 }}
          animate={{ scale: pillScale }}
          transition={{ type: "spring", stiffness: 220, damping: 18, delay: 0.7 + order * 0.09 }}
          className={cn(
            "on-paper flex items-center rounded-full font-semibold shadow-overlay",
            compact ? "h-11 w-[7.7rem] gap-2 pl-1.5 pr-3 text-caption" : "h-14 w-[12.1rem] gap-3 pl-2 pr-4 text-label"
          )}
          style={{ background: person ? CREAM : INK, color: person ? INK : CREAM }}
        >
          {person ? (
            <Avatar name={pair.who} size={icon} />
          ) : (
            <span className="flex shrink-0 items-center justify-center rounded-full bg-[#FF6B4A] text-[#17153B]" style={{ width: icon, height: icon }}>
              <pair.icon className={compact ? "h-4 w-4" : "h-5 w-5"} />
            </span>
          )}
          <span className="truncate">
            {person ? (compact ? pair.who.split(" ")[0] : pair.who) : compact ? pair.short : pair.job}
          </span>
        </motion.div>
      </div>
    </motion.div>
  );
}

/** One side's picture. Both fill the whole page; the hiring one is cut off at the dividing line. */
function Scene({ side, stage, angle, clipPath }: { side: Side; stage: Stage; angle: MotionValue<number>; clipPath?: MotionValue<string> }) {
  const { radius } = stage;
  const hiring = side === "hiring";
  const line = hiring ? CREAM : INK;
  const core = hiring ? CORAL : CREAM;
  const markTurn = useTransform(angle, (a) => a * 0.55 * DEGREES);
  const moonTurn = useTransform(angle, (a) => a * -1.7 * DEGREES);
  return (
    <motion.div aria-hidden className="absolute inset-0 overflow-hidden" style={{ background: hiring ? INK : CORAL, clipPath }}>
      <div className="absolute left-1/2" style={{ top: `${stage.centre * 100}%` }}>
        {[1, 0.66].map((r) => (
          <span key={r} className="absolute rounded-full border" style={{ width: radius * 2 * r, height: radius * 2 * r, left: -radius * r, top: -radius * r, borderColor: line, opacity: 0.28 }} />
        ))}
        <motion.div className="absolute left-0 top-0" style={{ rotate: moonTurn }}>
          {[0, 1, 2].map((m) => (
            <span key={m} className="absolute h-3.5 w-3.5 rounded-full" style={{ background: m ? line : core, transform: `translate(-50%,-50%) rotate(${m * 120}deg) translateX(${radius * 0.66}px)` }} />
          ))}
        </motion.div>
        <motion.div className="absolute" style={{ rotate: markTurn, width: radius * 0.92, height: radius * 0.92, left: -radius * 0.46, top: -radius * 0.46 }}>
          <OrbitMark arc={line} core={core} className="h-full w-full" />
        </motion.div>
        {PAIRS.map((p, i) => <Pill key={p.job} pair={p} order={i} side={side} stage={stage} angle={angle} />)}
      </div>
    </motion.div>
  );
}

function Door({ side, open, stacked, brief, onFocusChange, onEnter }: {
  side: Side;
  open: boolean;
  stacked: boolean;
  /** A short phone, with no room for the description. */
  brief: boolean;
  onFocusChange: (focused: boolean) => void;
  onEnter: () => void;
}) {
  const door = DOOR[side];
  const hiring = side === "hiring";
  return (
    <div
      className={cn(
        "pointer-events-none absolute z-10",
        stacked
          ? cn("inset-x-4", hiring ? "bottom-5" : "top-[18px]")
          : cn("bottom-[clamp(24px,4.5vh,48px)] w-[25vw] max-w-[21rem]", hiring ? "right-[max(2rem,calc(50%-600px))]" : "left-[max(2rem,calc(50%-584px))]")
      )}
      style={{ color: hiring ? CREAM : INK }}
    >
      {stacked && !hiring && <p aria-hidden className="mb-2 text-label">Every job has two sides. Which is yours?</p>}
      <h2 className="text-[clamp(2rem,3.4vw,3.1rem)] font-bold leading-[1.02] tracking-[-0.02em] min-[900px]:max-w-[6.2em]">{door.title}</h2>
      {!stacked && (
        <motion.ul
          initial={false}
          animate={{ height: open ? "auto" : 0, opacity: open ? 1 : 0 }}
          transition={{ duration: 0.4, ease: EASE }}
          className="overflow-hidden"
          aria-hidden={!open}
        >
          {door.more.map((m) => (
            <li key={m} className="flex gap-2 pt-3 text-body font-medium"><Check className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> {m}</li>
          ))}
        </motion.ul>
      )}
      <p className={cn("mt-3 text-body sm:text-body-lg", (open || brief) && "hidden")}>{door.text}</p>
      <Link
        to={SIDE_PATH[side]}
        onFocus={() => { onFocusChange(true); preload(SIDE_PATH[side]); }}
        onBlur={() => onFocusChange(false)}
        onClick={(e) => {
          e.stopPropagation(); // the half behind the link is clickable too
          if (!isPlainClick(e)) return;
          e.preventDefault();
          onEnter();
        }}
        className={cn(
          "group pointer-events-auto mt-4 inline-flex h-12 items-center gap-2 rounded-md px-5 text-label font-semibold sm:mt-5 sm:h-[52px]",
          hiring ? "bg-[#FF6B4A] text-[#17153B] hover:bg-[#FFAA92]" : "bg-[#17153B] text-[#FBF8F4] hover:bg-[#26235a] focus-visible:outline-[#17153B]"
        )}
      >
        {door.link} <ArrowRight className="h-[18px] w-[18px] transition-transform group-hover:translate-x-1" aria-hidden />
      </Link>
    </div>
  );
}

/** The front door: one orbit seen from both sides. Choosing a side opens that side's home page. */
export default function Landing() {
  usePageMeta(
    "Orbit Talent · See who fits, and why",
    "Orbit Talent shows job seekers how their CV fits a job, and helps hiring teams find the people who fit, with the reasons why."
  );
  const travel = useTravel();
  const calm = useCalm();
  const box = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const { w, h } = useSteadySize(screen);
  const [active, setActive] = useState<Side | null>(null);

  const stacked = w < 900;
  // Some phones show less than both choices and a full-size orbit need. The orbit gives way first,
  // then the descriptions.
  const tight = w < 600 && h >= 590 && h < 640;
  const brief = w < 600 && h < 590;
  // Sized so that no pill crosses a title anywhere on its way round.
  const stage: Stage = {
    radius: stacked ? Math.min(w * 0.36, h * (w > 600 ? 0.23 : tight ? 0.15 : 0.155)) : Math.min(h * 0.34, w * 0.168),
    centre: stacked ? (tight ? 0.52 : 0.5) : 0.455,
    compact: w < 1180,
    pillScale: stacked && h < 680 ? 0.8 : 1,
  };

  const angle = useMotionValue(0.4);
  useAnimationFrame((_, dt) => {
    if (!calm) angle.set(angle.get() + Math.min(dt, 50) * 0.00016);
  });

  // Where the line is, as a share of the page. It sweeps in from the edge once, then leans away from the pointer.
  const split = useMotionValue(calm ? 0.5 : 1);
  // A polygon rather than inset(): accessibility scanners take a large inset for hidden content.
  const clipPath = useTransform(split, (s) => {
    const at = `${s * 100}%`;
    return stacked ? `polygon(0 ${at}, 100% ${at}, 100% 100%, 0 100%)` : `polygon(${at} 0, 100% 0, 100% 100%, ${at} 100%)`;
  });
  const opened = useRef(false);
  useEffect(() => {
    const target = stacked || !active ? 0.5 : active === "seeker" ? 0.61 : 0.39;
    const sweep = opened.current
      ? animate(split, target, { type: "spring", stiffness: 90, damping: 18 })
      : animate(split, target, { duration: calm ? 0 : 1.3, delay: calm ? 0 : 0.15, ease: EASE });
    opened.current = true;
    return () => sweep.stop();
  }, [active, stacked, split, calm]);

  const enter = (side: Side) => {
    const b = box.current!.getBoundingClientRect();
    travel(SIDE_PATH[side], { x: b.left + b.width / 2, y: b.top + b.height * stage.centre });
  };
  const sideAt = (e: PointerEvent | MouseEvent): Side => {
    const b = box.current!.getBoundingClientRect();
    return (stacked ? (e.clientY - b.top) / b.height : (e.clientX - b.left) / b.width) < split.get() ? "seeker" : "hiring";
  };
  const pointAt = (side: Side) => {
    if (side === active) return;
    setActive(side);
    preload(SIDE_PATH[side]);
  };
  const door = (side: Side) => (
    <Door side={side} open={active === side && !stacked} stacked={stacked} brief={brief} onFocusChange={(f) => setActive(f ? side : null)} onEnter={() => enter(side)} />
  );

  return (
    // Each whole half is a shortcut for mouse and touch. Keyboard and screen reader users have the two links.
    <div
      ref={box}
      role="presentation"
      className="relative cursor-pointer select-none overflow-hidden"
      style={{ height: h }}
      onPointerMove={(e) => { if (e.pointerType === "mouse") pointAt(sideAt(e)); }}
      onPointerLeave={() => setActive(null)}
      onClick={(e) => enter(sideAt(e))}
    >
      {/* Only measured. The page itself takes the steady height, so the orbit doesn't resize during scrolling. */}
      <div ref={screen} aria-hidden className="invisible absolute inset-x-0 top-0 h-[calc(100svh-65px)] min-h-[470px] min-[600px]:min-h-[640px]" />
      <h1 className="sr-only">Every job has two sides. Which is yours? Orbit Talent helps job seekers and hiring teams see who fits, and why.</h1>
      <Scene side="seeker" stage={stage} angle={angle} />
      <Scene side="hiring" stage={stage} angle={angle} clipPath={clipPath} />
      {!stacked && (
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[clamp(24px,6vh,64px)] z-10 font-display text-[clamp(1.4rem,2.1vw,1.9rem)] font-semibold leading-tight">
          <p className="absolute left-[max(2rem,calc(50%-584px))] w-[24vw] max-w-[17rem]" style={{ color: INK }}>Every job has two sides.</p>
          <p className="absolute right-[max(2rem,calc(50%-600px))] w-[25vw] max-w-[21rem]" style={{ color: CREAM }}>Which is yours?</p>
        </div>
      )}
      {door("seeker")}
      {door("hiring")}
    </div>
  );
}
