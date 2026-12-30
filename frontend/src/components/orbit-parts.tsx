import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const ARCS = [
  "M36.16 6.13A46 46 0 0 1 92.5 32.4L85.92 34.8A39 39 0 0 0 38.56 12.72Z",
  "M93.87 36.16A46 46 0 0 1 67.6 92.5L63.15 80.27A33 33 0 0 0 81.64 40.61Z",
  "M63.84 93.87A46 46 0 0 1 7.5 67.6L25.38 61.09A27 27 0 0 0 57.33 75.99Z",
  "M6.13 63.84A46 46 0 0 1 32.4 7.5L41.31 31.98A20 20 0 0 0 30.62 54.93Z",
];

/** The logo's orbit, filled one part at a time while someone joins. Decorative. */
export function OrbitParts({ filled, className, children }: { filled: number; className?: string; children?: ReactNode }) {
  return (
    <div aria-hidden className={cn("relative", className)}>
      <svg viewBox="0 0 100 100" className="h-full w-full">
        {ARCS.map((d, i) => (
          <g key={i}>
            <path d={d} fill="currentColor" opacity={0.14} />
            <path d={d} fill="#FF6B4A" className="orbit-part" data-on={i < filled} />
          </g>
        ))}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}
