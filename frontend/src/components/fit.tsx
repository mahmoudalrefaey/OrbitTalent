import type { Candidate, ScoreStatus } from "@/api/client";
import { cn } from "@/lib/utils";

/**
 * Fit — the signature component (DESIGN_SYSTEM §9).
 * A person is never shown as a bare number or a red/green verdict: the ring
 * is one calm colour, and a plain-language label always travels with it.
 */

export type FitBand = "strong" | "good" | "partial" | "early";

export const FIT_LABEL: Record<FitBand, string> = {
  strong: "Strong fit",
  good: "Good fit",
  partial: "Partial fit",
  early: "Early fit",
};

/** Thresholds in one place so product and backend can agree (roadmap open decision 2). */
export function fitBand(score: number): FitBand {
  if (score >= 80) return "strong";
  if (score >= 65) return "good";
  if (score >= 45) return "partial";
  return "early";
}

/**
 * The candidate's fit on a 0–100 scale. Uses the blended overall score when
 * available, otherwise the job-match percentage.
 */
export function candidateFit(
  c: Pick<Candidate, "overall_score" | "job_match_pct">
): number | null {
  if (c.overall_score != null) return Math.round(c.overall_score);
  if (c.job_match_pct != null) return Math.round(c.job_match_pct);
  return null;
}

/**
 * What to say when there's no fit to show. A CV that stopped at the basics
 * check was looked at, so "not assessed yet" would suggest it's still queued.
 */
export function notAssessedText(status: ScoreStatus): string {
  if (status === "filtered_out") return "Not fully assessed";
  if (status === "failed") return "Couldn't assess";
  return "Not assessed yet";
}

const SEGMENTS = 4;
const GAP_DEG = 14; // matches the open gaps in the logo's orbit

/** Segmented orbit ring. Decorative by default; give `label` to expose it. */
export function OrbitRing({
  value,
  size = 32,
  label,
  className,
  children,
}: {
  value: number | null;
  size?: number;
  label?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const stroke = size <= 40 ? 4 : size <= 72 ? 6 : 8;
  const r = (size - stroke) / 2;
  const C = 2 * Math.PI * r;
  const seg = C / SEGMENTS;
  const gap = (GAP_DEG / 360) * C;
  const segLen = seg - gap;
  const filled = value == null ? 0 : (Math.max(0, Math.min(100, value)) / 100) * C;

  return (
    <span
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        {Array.from({ length: SEGMENTS }).map((_, i) => {
          const start = i * seg + gap / 2;
          const fill = Math.max(0, Math.min(segLen, filled - start));
          return (
            <g key={i}>
              <circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                strokeWidth={stroke}
                strokeLinecap="round"
                className="stroke-border"
                strokeDasharray={`${segLen} ${C}`}
                strokeDashoffset={-start}
              />
              {fill > 0 && (
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  className="stroke-primary-strong transition-[stroke-dasharray] duration-gentle ease-enter"
                  strokeDasharray={`${fill} ${C}`}
                  strokeDashoffset={-start}
                />
              )}
            </g>
          );
        })}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center">
        {children ??
          (size <= 40 && (
            <span
              className="rounded-full bg-primary"
              style={{ width: size * 0.22, height: size * 0.22 }}
            />
          ))}
      </span>
    </span>
  );
}

/** Ring + label (+ muted number for recruiters). The default list/card display. */
export function FitBadge({
  value,
  showNumber = true,
  size = 32,
  className,
  emptyText = "Not assessed yet",
}: {
  value: number | null;
  showNumber?: boolean;
  size?: number;
  className?: string;
  /** Shown instead of a label when there's no fit; see notAssessedText. */
  emptyText?: string;
}) {
  if (value == null) {
    return (
      <span className={cn("inline-flex items-center gap-2 text-caption text-muted-foreground", className)}>
        <OrbitRing value={null} size={size} />
        {emptyText}
      </span>
    );
  }
  const band = fitBand(value);
  return (
    <span
      className={cn("inline-flex items-center gap-2", className)}
      role="img"
      aria-label={`${FIT_LABEL[band]}, ${value} out of 100`}
    >
      <OrbitRing value={value} size={size} />
      <span className="flex flex-col leading-tight" aria-hidden>
        <span className="text-label font-semibold text-foreground">{FIT_LABEL[band]}</span>
        {showNumber && <span className="tabular text-caption text-muted-foreground">{value} / 100</span>}
      </span>
    </span>
  );
}

/** Large ring for profile headers: label inside the ring. */
export function FitRingLarge({
  value,
  size = 120,
  emptyText = "Not assessed yet",
}: {
  value: number | null;
  size?: number;
  emptyText?: string;
}) {
  const band = value == null ? null : fitBand(value);
  return (
    <OrbitRing
      value={value}
      size={size}
      label={band ? `${FIT_LABEL[band]}, ${value} out of 100` : emptyText}
    >
      <span className="flex flex-col items-center px-3 text-center leading-tight">
        <span className="font-display text-[15px] font-semibold text-foreground">
          {band ? FIT_LABEL[band].replace(" fit", "") : "—"}
        </span>
        <span className="text-caption text-muted-foreground">
          {band ? "fit" : emptyText.replace(/ yet$/, "").toLowerCase()}
        </span>
      </span>
    </OrbitRing>
  );
}
