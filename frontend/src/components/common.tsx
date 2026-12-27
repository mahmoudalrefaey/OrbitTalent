import type { CandidateStage, RejectionReason, ScoreStatus } from "@/api/client";
import { CANDIDATE_STAGES } from "@/api/client";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Progress } from "@/components/ui/misc";
import { Select } from "@/components/ui/select";
import { FitBadge } from "@/components/fit";
import { SkillGroup } from "@/components/skills";
import { useScoringDetails } from "@/lib/prefs";
import { cn } from "@/lib/utils";

/** Human, sentence-case labels for the ATS stages (BRAND_IDENTITY §6). */
export const STAGE_LABELS: Record<CandidateStage, string> = {
  new: "New",
  ai_screened: "Screened",
  qualified: "Qualified",
  shortlisted: "Shortlisted",
  assessment_pending: "Assessment pending",
  assessment_passed: "Assessment passed",
  interview_scheduled: "Interview scheduled",
  interview_passed: "Interview passed",
  final_review: "Final review",
  offer_sent: "Offer sent",
  hired: "Hired",
  rejected: "Not moving forward",
  withdrawn: "Withdrawn",
};

/** Team-only reasons. Candidates never see these. */
export const REJECTION_LABELS: Record<RejectionReason, string> = {
  low_ai_score: "Lower overall fit",
  missing_required_skills: "Missing must-have skills",
  wrong_experience_level: "Different experience level",
  wrong_location: "Location doesn't work",
  country_restriction: "Country restriction",
  duplicate_application: "Duplicate application",
  recruiter_decision: "Team decision",
};

type Variant = NonNullable<BadgeProps["variant"]>;

const STAGE_VARIANT: Record<CandidateStage, Variant> = {
  new: "secondary",
  ai_screened: "secondary",
  qualified: "default",
  shortlisted: "default",
  assessment_pending: "info",
  assessment_passed: "sage",
  interview_scheduled: "lavender",
  interview_passed: "sage",
  final_review: "info",
  offer_sent: "success",
  hired: "success",
  rejected: "outline", // neutral, never red
  withdrawn: "outline",
};

export function StageBadge({ stage, className }: { stage: CandidateStage; className?: string }) {
  return (
    <Badge variant={STAGE_VARIANT[stage]} className={className}>
      {STAGE_LABELS[stage]}
    </Badge>
  );
}

/** Kept for existing call sites: overall score (0–10) shown as a fit label. */
export function ScoreBadge({ score }: { score: number | null }) {
  return <FitBadge value={score == null ? null : Math.round(score * 10)} />;
}

export function Meter({ value, label }: { value: number | null; label: string }) {
  const v = value ?? 0;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-caption">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular font-medium text-foreground">
          {value == null ? "—" : `${Math.round(v)}%`}
        </span>
      </div>
      <Progress value={v} label={label} />
    </div>
  );
}

/** Matched = "What lines up"; missing = "Skills to build" (never red). */
export function KeywordChips({ items, kind }: { items: string[]; kind: "good" | "bad" }) {
  return (
    <SkillGroup
      title={kind === "good" ? "What lines up" : "Skills to build"}
      skills={items}
      kind={kind === "good" ? "matched" : "missing"}
      empty={kind === "good" ? "No matching skills found yet." : "Nothing missing. Every listed skill is covered."}
    />
  );
}

export function StageSelect({
  value,
  onChange,
  className,
  label = "Stage",
}: {
  value: CandidateStage;
  onChange: (s: CandidateStage) => void;
  className?: string;
  label?: string;
}) {
  return (
    <Select
      value={value}
      aria-label={label}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.value as CandidateStage)}
      className={cn("h-9 text-label", className)}
    >
      {CANDIDATE_STAGES.map((s) => (
        <option key={s} value={s}>
          {STAGE_LABELS[s]}
        </option>
      ))}
    </Select>
  );
}

const STATUS_META: Record<ScoreStatus, { text: string; variant: Variant } | null> = {
  pending: { text: "Waiting to be read", variant: "secondary" },
  processing: { text: "Reading the CV…", variant: "info" },
  scored: null, // ready: nothing to say
  filtered_out: { text: "Outside the basics", variant: "warning" },
  failed: { text: "Couldn't read CV", variant: "danger" },
};

/** Only speaks up when something is in progress or needs attention. */
export function StatusTag({ status }: { status: ScoreStatus }) {
  const s = STATUS_META[status];
  if (!s) return null;
  return <Badge variant={s.variant}>{s.text}</Badge>;
}

const TIER_META: Record<number, { label: string; hint: string }> = {
  0: { label: "Rules only", hint: "Resolved by deterministic rules (no model cost)" },
  1: { label: "Similarity", hint: "Filtered by embedding similarity" },
  2: { label: "Quick model", hint: "Scored by the quick model" },
  3: { label: "Deep model", hint: "Deep model, precise scoring" },
};

/**
 * Which scoring stage produced a result. Internal detail: rendered only when
 * "Show scoring details" is on in Settings.
 */
export function TierBadge({ tier }: { tier: number }) {
  const show = useScoringDetails();
  if (!show) return null;
  const meta = TIER_META[tier] ?? TIER_META[0];
  return (
    <Badge variant="outline" title={meta.hint}>
      {meta.label}
    </Badge>
  );
}
