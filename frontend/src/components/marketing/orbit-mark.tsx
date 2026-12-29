import { useRef } from "react";
import { motion, useInView } from "framer-motion";
import { EASE, useCalm } from "./motion";

/** The four arcs of the logo symbol, unchanged, so they can move as a graphic. */
const ARCS = [
  "M36.16 6.13A46 46 0 0 1 92.5 32.4L85.92 34.8A39 39 0 0 0 38.56 12.72Z",
  "M93.87 36.16A46 46 0 0 1 67.6 92.5L63.15 80.27A33 33 0 0 0 81.64 40.61Z",
  "M63.84 93.87A46 46 0 0 1 7.5 67.6L25.38 61.09A27 27 0 0 0 57.33 75.99Z",
  "M6.13 63.84A46 46 0 0 1 32.4 7.5L41.31 31.98A20 20 0 0 0 30.62 54.93Z",
];

/** The orbit as artwork: its arcs swing into place once, then the whole mark turns slowly.
 *  `seconds` is one full turn; 0 leaves the turning to the parent. For the logo itself, use `Logo`. */
export function OrbitMark({ arc, core, seconds = 0, className }: {
  arc: string;
  core: string;
  seconds?: number;
  className?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const calm = useCalm();
  const seen = useInView(ref, { amount: 0.2, once: true });
  const visible = useInView(ref);
  return (
    <svg ref={ref} viewBox="0 0 100 100" className={className} aria-hidden overflow="visible">
      <g
        className={calm || !seconds ? undefined : "orbit-turn"}
        style={{ animationDuration: `${seconds}s`, animationPlayState: visible ? "running" : "paused" }}
      >
        {ARCS.map((d, i) => (
          <motion.path
            key={d}
            d={d}
            fill={arc}
            style={{ transformBox: "view-box", transformOrigin: "50% 50%" }}
            initial={calm ? false : { rotate: -110 - i * 40, opacity: 0 }}
            animate={calm || seen ? { rotate: 0, opacity: 1 } : undefined}
            transition={{ duration: 1.5, delay: i * 0.09, ease: EASE }}
          />
        ))}
        <circle cx="55.5" cy="55" r="12" fill={core} />
      </g>
    </svg>
  );
}
