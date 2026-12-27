import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { api, type Analytics, type Candidate } from "@/api/client";
import { STAGE_LABELS } from "@/components/common";
import { FIT_LABEL, candidateFit, fitBand, type FitBand } from "@/components/fit";
import { EmptyState, InlineAlert } from "@/components/feedback";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { downloadCsv, toCsv } from "@/lib/csv";
import { useScoringDetails } from "@/lib/prefs";
import { cn, formatUsd } from "@/lib/utils";

/**
 * Insights (REDESIGN_BLUEPRINT §4.8): three views, each with a one-line
 * takeaway and a table alternative. Replaces Overview, Analytics and Skill Gaps.
 */

function Panel({
  title,
  takeaway,
  table,
  children,
  action,
}: {
  title: string;
  takeaway: ReactNode;
  table: ReactNode;
  children: ReactNode;
  action?: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className="rounded-lg border border-border bg-card p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h2 className="text-title-md text-foreground">{title}</h2>
          <p className="max-w-prose text-body text-muted-foreground">{takeaway}</p>
        </div>
        <div className="flex items-center gap-1">
          {action}
          <Button variant="ghost" size="sm" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>
            {asTable ? "View as chart" : "View as table"}
          </Button>
        </div>
      </div>
      {asTable ? table : children}
    </section>
  );
}

function Bar({ label, value, max, note }: { label: string; value: number; max: number; note?: string }) {
  return (
    <li className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 sm:grid-cols-[minmax(0,12rem)_1fr_auto]">
      <span className="truncate text-label text-foreground" title={label}>{label}</span>
      <span className="h-6 overflow-hidden rounded-sm bg-secondary" aria-hidden>
        <span
          className="block h-full rounded-sm bg-primary-strong/85"
          style={{ width: `${max ? Math.max((value / max) * 100, value ? 3 : 0) : 0}%` }}
        />
      </span>
      <span className="tabular w-20 text-right text-caption text-muted-foreground">{note ?? value}</span>
    </li>
  );
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-body">
        <thead>
          <tr className="border-b border-border text-left text-caption text-muted-foreground">
            {head.map((h) => (
              <th key={h} scope="col" className="px-2 py-2 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border/60 last:border-0">
              {r.map((cell, j) => (
                <td key={j} className={cn("px-2 py-2", j === 0 ? "text-foreground" : "tabular text-muted-foreground")}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const BAND_ORDER: FitBand[] = ["strong", "good", "partial", "early"];
/**
 * Fit bands come from the candidates themselves (same rule as the People cards).
 * The API's score_distribution uses integer buckets (1-2 … 9-10), which can't
 * be mapped onto fit bands exactly and skips scores like 8.6.
 */
function bandsFromCandidates(list: Candidate[]): Record<FitBand, number> {
  const out: Record<FitBand, number> = { strong: 0, good: 0, partial: 0, early: 0 };
  for (const c of list) {
    if (c.score_status !== "scored") continue;
    const fit = candidateFit(c);
    if (fit != null) out[fitBand(fit)] += 1;
  }
  return out;
}

export default function Insights() {
  const { jobId } = useParams();
  const id = Number(jobId);
  const showDetails = useScoringDetails();
  const { data: a, isLoading, isError, refetch } = useQuery({
    queryKey: ["analytics", id],
    queryFn: () => api.analytics(id),
    enabled: !Number.isNaN(id),
  });
  // Shares the People tab's cache, so this is usually instant.
  const { data: candidates = [] } = useQuery({
    queryKey: ["candidates", id],
    queryFn: () => api.listCandidates(id),
    enabled: !Number.isNaN(id),
  });

  if (isError)
    return (
      <InlineAlert tone="error" title="Insights didn't load" action={<Button size="sm" variant="secondary" onClick={() => refetch()}>Try again</Button>}>
        Check your connection and try again.
      </InlineAlert>
    );

  if (isLoading || !a)
    return (
      <div className="space-y-5">
        <Skeleton className="h-64 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );

  if (a.total === 0)
    return (
      <EmptyState
        title="Insights appear once people apply"
        action={<Link to={`/app/jobs/${id}/candidates`} className={buttonVariants()}>Add candidates</Link>}
      >
        Add a few CVs and we'll show how the role is attracting people and which skills are hardest to find.
      </EmptyState>
    );

  return (
    <div className="space-y-5">
      <Funnel a={a} />
      <SkillGapsPanel a={a} jobId={id} />
      <FitSpread candidates={candidates} />
      {showDetails && <ScoringUsage a={a} />}
    </div>
  );
}

function Funnel({ a }: { a: Analytics }) {
  const label = (s: string) => STAGE_LABELS[s as keyof typeof STAGE_LABELS] ?? s.replace(/_/g, " ");
  // Teams often skip stages (New → Interview), so stages nobody has reached are
  // hidden and "moved on" compares each shown stage with the one before it.
  const steps = a.funnel
    .filter((s) => s.count > 0)
    .map((s, i, arr) => ({
      ...s,
      movedOn: i === 0 ? null : Math.round((100 * s.count) / arr[i - 1].count),
    }));
  const hidden = a.funnel.length - steps.length;
  const max = Math.max(...steps.map((s) => s.count), 1);

  let worst: { from: string; to: string; pct: number } | null = null;
  for (let i = 1; i < steps.length; i++) {
    const pct = steps[i].movedOn!;
    if (!worst || pct < worst.pct) worst = { from: label(steps[i - 1].stage), to: label(steps[i].stage), pct };
  }
  const takeaway = worst && worst.pct < 100
    ? `The biggest drop is from ${worst.from} to ${worst.to}: ${worst.pct}% move on.`
    : worst
    ? `Nobody has dropped out yet: everyone who reached ${worst.from} moved on to ${worst.to}.`
    : `${a.total} ${a.total === 1 ? "person" : "people"} so far, ${a.scored} of them fully assessed.`;

  return (
    <Panel
      title="How people move through the process"
      takeaway={takeaway}
      table={
        <Table
          head={["Stage", "People", "Moved on from previous"]}
          rows={steps.map((s) => [label(s.stage), s.count, s.movedOn != null ? `${s.movedOn}%` : "—"])}
        />
      }
    >
      {steps.length === 0 ? (
        <p className="text-body text-muted-foreground">Nobody has entered the process yet.</p>
      ) : (
        <ul className="space-y-2">
          {steps.map((s) => (
            <Bar
              key={s.stage}
              label={label(s.stage)}
              value={s.count}
              max={max}
              note={`${s.count}${s.movedOn != null ? ` · ${s.movedOn}%` : ""}`}
            />
          ))}
        </ul>
      )}
      {hidden > 0 && steps.length > 0 && (
        <p className="mt-3 text-caption text-muted-foreground">
          {hidden} {hidden === 1 ? "stage nobody has reached yet is" : "stages nobody has reached yet are"} hidden.
        </p>
      )}
    </Panel>
  );
}

function SkillGapsPanel({ a, jobId }: { a: Analytics; jobId: number }) {
  const gaps = a.skill_gaps.length
    ? a.skill_gaps
    : a.top_missing_keywords.map((m) => ({ keyword: m.keyword, required: false, count: m.count, pct: 0, example_candidate_ids: [] }));
  const top = gaps.slice(0, 10);
  const max = top[0]?.count ?? 1;
  const lead = top[0];
  const takeaway = lead
    ? `${lead.pct ? `${Math.round(lead.pct)}% of people` : `${lead.count} people`} don't list ${lead.keyword}.${
        lead.required
          ? " If it can be learned on the job, consider making it a nice-to-have."
          : " It's already a nice-to-have, so it lowers fit a little but doesn't rule anyone out."
      }`
    : "No skill gaps yet. Everyone covers what the role asks for.";

  return (
    <Panel
      title="Skills that are hard to find"
      takeaway={takeaway}
      action={
        gaps.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              downloadCsv(
                `role-${jobId}-skill-gaps.csv`,
                toCsv(gaps.map((g) => ({ skill: g.keyword, people_missing: g.count, pct_missing: g.pct })), ["skill", "people_missing", "pct_missing"])
              )
            }
          >
            <Download aria-hidden /> CSV
          </Button>
        )
      }
      table={<Table head={["Skill", "People without it", "Share"]} rows={gaps.map((g) => [g.keyword, g.count, g.pct ? `${Math.round(g.pct)}%` : "—"])} />}
    >
      {top.length === 0 ? (
        <p className="text-body text-muted-foreground">Nothing to show yet.</p>
      ) : (
        <ul className="space-y-2">
          {top.map((g) => (
            <Bar key={g.keyword} label={g.keyword} value={g.count} max={max} note={g.pct ? `${g.pct}%` : String(g.count)} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function FitSpread({ candidates }: { candidates: Candidate[] }) {
  const bands = bandsFromCandidates(candidates);
  const total = BAND_ORDER.reduce((s, b) => s + bands[b], 0);
  const max = Math.max(...BAND_ORDER.map((b) => bands[b]), 1);
  const strongGood = bands.strong + bands.good;
  const takeaway = total
    ? `${strongGood} of ${total} assessed people are a strong or good fit.`
    : "Fit levels appear once CVs have been assessed.";
  return (
    <Panel
      title="How well people fit"
      takeaway={takeaway}
      table={<Table head={["Fit", "People"]} rows={BAND_ORDER.map((b) => [FIT_LABEL[b], bands[b]])} />}
    >
      <ul className="space-y-2">
        {BAND_ORDER.map((b) => (
          <Bar key={b} label={FIT_LABEL[b]} value={bands[b]} max={max} />
        ))}
      </ul>
    </Panel>
  );
}

/** Internal telemetry, shown only with "Show scoring details" on. */
function ScoringUsage({ a }: { a: Analytics }) {
  const tiers = ["0", "1", "2", "3"].map((k) => [`Stage ${k}`, a.tier_distribution[k] ?? 0] as [string, number]);
  return (
    <section className="rounded-lg border border-dashed border-input bg-card p-4 sm:p-5">
      <h2 className="text-title-md text-foreground">Scoring and usage</h2>
      <p className="mb-4 text-body text-muted-foreground">Visible because "Show scoring details" is on in Settings.</p>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          ["Estimated cost", formatUsd(a.est_total_cost_usd)],
          ["Cache hit rate", `${Math.round(a.cache_hit_rate * 100)}%`],
          ["Avg CV readability", a.avg_ats_score != null ? `${a.avg_ats_score}%` : "—"],
          ["Filtered by basics", String(a.filtered_out)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-caption text-muted-foreground">{k}</dt>
            <dd className="tabular text-title-sm text-foreground">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4">
        <Table head={["Scoring stage", "People"]} rows={tiers} />
      </div>
    </section>
  );
}
