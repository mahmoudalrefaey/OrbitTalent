import { useParams, Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronDown, FileText, Lightbulb, MapPin, Briefcase, GraduationCap } from "lucide-react";
import { api, type CandidateDetail as CD, type CandidateStage } from "@/api/client";
import { Meter, STAGE_LABELS, StageBadge, StageSelect, StatusTag, TierBadge } from "@/components/common";
import { Avatar } from "@/components/avatar";
import { FIT_LABEL, FitRingLarge, candidateFit, fitBand, notAssessedText } from "@/components/fit";
import { SkillGroup } from "@/components/skills";
import { InlineAlert } from "@/components/feedback";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { candidateLocation, candidateName, firstName } from "@/lib/people";
import { useScoringDetails } from "@/lib/prefs";
import { cn, formatUsd, errorText } from "@/lib/utils";

function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border border-border bg-card p-4 sm:p-5", className)}>
      <h2 className="mb-3 text-title-md text-foreground">{title}</h2>
      {children}
    </section>
  );
}

/** Plain-language one-liner built from deterministic counts (never overstated). */
function fitSentence(c: CD, name: string): string {
  const have = c.matched_keywords.length;
  const total = have + c.missing_keywords.length;
  if (c.score_status === "filtered_out")
    return `${name}'s CV doesn't mention enough of the skills this role requires, so we stopped before a full assessment. If you think we've missed something, the CV text is at the bottom of this page.`;
  const fit = candidateFit(c);
  if (fit == null || total === 0) return `We're still working out how ${name}'s experience lines up with this role.`;
  const label = FIT_LABEL[fitBand(fit)];
  const gap = c.missing_keywords[0];
  return `${label}. ${name} covers ${have} of ${total} skills this role asks for${gap ? `; ${gap} is the main one not found in the CV.` : "."}`;
}

export default function CandidateDetail() {
  const { jobId, candidateId } = useParams();
  const cid = Number(candidateId);
  const qc = useQueryClient();
  const toast = useToast();
  const showDetails = useScoringDetails();

  const { data: c, isError, refetch } = useQuery({
    queryKey: ["candidate", cid],
    queryFn: () => api.getCandidate(cid),
    enabled: !Number.isNaN(cid),
  });
  const { data: history = [] } = useQuery({
    queryKey: ["candidate-history", cid],
    queryFn: () => api.candidateHistory(cid),
    enabled: !Number.isNaN(cid),
  });

  const stage = useMutation({
    mutationFn: ({ to }: { to: CandidateStage; from: CandidateStage; undo?: boolean }) => api.updateStage(cid, to),
    onSuccess: (_r, { to, from, undo }) => {
      qc.invalidateQueries({ queryKey: ["candidate", cid] });
      qc.invalidateQueries({ queryKey: ["candidate-history", cid] });
      qc.invalidateQueries({ queryKey: ["candidates", Number(jobId)] });
      if (!undo && c)
        toast({
          tone: "success",
          message: `Moved ${firstName(candidateName(c))} to ${STAGE_LABELS[to]}.`,
          action: { label: "Undo", onClick: () => stage.mutate({ to: from, from: to, undo: true }) },
        });
    },
    onError: (e) => toast({ tone: "error", message: `That didn't save: ${errorText(e)}` }),
  });

  const back = (
    <Link
      to={`/app/jobs/${jobId}/candidates`}
      className="inline-flex items-center gap-1 text-caption text-muted-foreground hover:text-foreground"
    >
      <ChevronLeft className="h-4 w-4" aria-hidden /> Back to people
    </Link>
  );

  if (isError) {
    return (
      <div className="space-y-4">
        {back}
        <InlineAlert
          tone="error"
          title="This profile didn't load"
          action={<Button size="sm" variant="secondary" onClick={() => refetch()}>Try again</Button>}
        >
          Check your connection and try again.
        </InlineAlert>
      </div>
    );
  }

  if (!c) {
    return (
      <div className="space-y-4">
        {back}
        <Skeleton className="h-32 w-full rounded-lg" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-72 w-full rounded-lg lg:col-span-2" />
          <Skeleton className="h-72 w-full rounded-lg" />
        </div>
      </div>
    );
  }

  const name = candidateName(c);
  const first = firstName(name);
  const place = candidateLocation(c);
  const fit = c.score_status === "scored" ? candidateFit(c) : null;
  const closed = c.stage === "rejected" || c.stage === "withdrawn";
  // The basics check writes a technical note; the sentence above already says it plainly.
  const summary = c.score_status === "filtered_out" && !showDetails ? "" : c.reasoning?.trim();

  return (
    <div className="space-y-5">
      {back}

      {/* Profile header */}
      <header className="flex flex-col gap-5 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-center sm:p-6">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <Avatar name={name} size={56} />
          <div className="min-w-0 space-y-2">
            <h1 className="text-title-lg text-foreground">{name}</h1>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted-foreground">
              {place && (
                <li className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden />{place}</li>
              )}
              {c.experience_years != null && (
                <li className="flex items-center gap-1"><Briefcase className="h-3.5 w-3.5" aria-hidden />{c.experience_years} years experience</li>
              )}
              {c.education && (
                <li className="flex items-center gap-1"><GraduationCap className="h-3.5 w-3.5" aria-hidden />{c.education}</li>
              )}
              <li className="flex items-center gap-1"><FileText className="h-3.5 w-3.5" aria-hidden />{c.filename}</li>
            </ul>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {closed ? (
                <StageBadge stage={c.stage} />
              ) : (
                <StageSelect
                  value={c.stage}
                  label={`Stage for ${name}`}
                  onChange={(to) => stage.mutate({ to, from: c.stage })}
                  className="h-11 w-52"
                />
              )}
              <StatusTag status={c.score_status} />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4 sm:flex-col sm:gap-1">
          <FitRingLarge value={fit} size={112} emptyText={notAssessedText(c.score_status)} />
          {fit != null && <span className="tabular text-caption text-muted-foreground">{fit} / 100</span>}
        </div>
      </header>

      {c.score_status === "failed" && (
        <InlineAlert tone="error" title={`We couldn't read ${c.filename}`}>
          It may be a scanned image or a protected file. Ask {first} for a text-based PDF or a Word file and upload it again.
          {c.error && showDetails && (
            <details className="mt-2 text-caption">
              <summary className="cursor-pointer">Technical details</summary>
              <code className="mt-1 block whitespace-pre-wrap break-words">{c.error}</code>
            </details>
          )}
        </InlineAlert>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Section title="Why this fit">
            <p className="max-w-prose text-body-lg text-foreground">{fitSentence(c, first)}</p>
            {summary && (
              <p className="mt-3 max-w-prose whitespace-pre-wrap text-body text-copy">{summary}</p>
            )}
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <SkillGroup
                title="What lines up"
                skills={c.matched_keywords}
                kind="matched"
                empty={
                  c.score_status === "pending" || c.score_status === "processing"
                    ? "No matching skills found in the CV yet."
                    : "None of this role's listed skills were found in the CV."
                }
              />
              <SkillGroup
                title="Skills to build"
                description="Not found in this CV. Worth asking about."
                skills={c.missing_keywords}
                kind="missing"
                empty="Nothing missing. Every listed skill is covered."
              />
            </div>

            <details className="group mt-5 rounded-md bg-accent px-4 py-3 text-accent-foreground">
              <summary className="flex cursor-pointer list-none items-center gap-2 text-label font-semibold">
                <Lightbulb className="h-4 w-4" aria-hidden />
                How we worked this out
                <ChevronDown className="ml-auto h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="mt-3 space-y-4 text-body text-foreground">
                <p className="max-w-prose">
                  We compared the skills and experience in {first}'s CV with what this role asks for, then weighed must-haves more heavily than nice-to-haves. The fit also reflects how clearly the CV could be read.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Meter value={c.job_match_pct} label="Match with the role" />
                  <Meter value={c.ats_score} label="How readable the CV is" />
                </div>
                {showDetails && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-caption text-muted-foreground">
                    <span className="font-semibold text-foreground">Scoring details:</span>
                    <TierBadge tier={c.tier_reached} />
                    {c.cache_hit && <span>cached result</span>}
                    <span>{formatUsd(c.est_cost_usd)}</span>
                  </div>
                )}
              </div>
            </details>
          </Section>

          {(c.evaluation?.verdicts.length ?? 0) > 0 && (
            <Section title="Requirement by requirement">
              <ul className="space-y-3">
                {c.evaluation!.verdicts.map((v) => (
                  <li key={v.requirement} className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "h-2 w-2 shrink-0 rounded-full",
                          v.met === "yes" ? "bg-success" : v.met === "partial" ? "bg-warning" : "bg-muted-foreground/40"
                        )}
                        aria-hidden
                      />
                      <span className="text-label font-semibold text-foreground">{v.requirement}</span>
                      <span className="text-caption text-muted-foreground">
                        {v.met === "yes" ? "shown" : v.met === "partial" ? "partly shown" : "not shown"}
                      </span>
                    </div>
                    {v.evidence && <p className="pl-4 text-caption text-muted-foreground">“{v.evidence}”</p>}
                  </li>
                ))}
              </ul>
              {(c.evaluation!.concerns.length ?? 0) > 0 && (
                <div className="mt-4 space-y-1">
                  <p className="text-label font-semibold text-foreground">Worth asking about</p>
                  <ul className="list-disc space-y-1 pl-5 text-body text-copy">
                    {c.evaluation!.concerns.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
              )}
            </Section>
          )}

          {!c.evaluation && c.coverage.length > 0 && (
            <Section title="Requirement by requirement">
              <div className="grid gap-4 sm:grid-cols-2">
                {c.coverage.map((r) => (
                  <div key={r.requirement} className="space-y-1">
                    <Meter value={Math.round(r.coverage * 100)} label={r.requirement} />
                    {r.evidence && <p className="line-clamp-2 text-caption text-muted-foreground">“{r.evidence}”</p>}
                  </div>
                ))}
              </div>
            </Section>
          )}

          {c.ats_issues.length > 0 && (
            <Section title="About this CV's format">
              <p className="mb-2 text-body text-muted-foreground">
                These can make a CV harder to read. They don't count against {first}'s experience.
              </p>
              <ul className="list-disc space-y-1 pl-5 text-body text-copy">
                {c.ats_issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Original CV">
            <details>
              <summary className="cursor-pointer text-label font-semibold text-link hover:underline">
                Show the text we read from {c.filename}
              </summary>
              <pre className="mt-3 max-h-[420px] overflow-auto whitespace-pre-wrap rounded-md bg-secondary p-4 font-sans text-body text-copy">
                {c.parsed_text || "No text could be read from this file."}
              </pre>
            </details>
          </Section>
        </div>

        <aside className="space-y-5">
          <Section title="Details">
            <dl className="space-y-3 text-body">
              <Fact term="Languages" value={c.languages.join(", ")} />
              <Fact term="Certifications" value={c.certifications.join(", ")} />
              <Fact term="Expected salary" value={c.expected_salary ? c.expected_salary.toLocaleString() : ""} />
              <Fact term="Added" value={new Date(c.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })} />
            </dl>
          </Section>

          <Section title="History">
            {history.length === 0 ? (
              <p className="text-body text-muted-foreground">No stage changes yet.</p>
            ) : (
              <ol className="relative space-y-4 border-l border-border pl-5">
                {[...history].reverse().map((h) => (
                  <li key={h.id} className="relative">
                    <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary-strong ring-4 ring-card" aria-hidden />
                    <p className="text-label text-foreground">{STAGE_LABELS[h.to_stage]}</p>
                    <p className="text-caption text-muted-foreground">
                      {new Date(h.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                      {h.reason ? ` · ${h.reason}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </aside>
      </div>
    </div>
  );
}

function Fact({ term, value }: { term: string; value: string }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-caption text-muted-foreground">{term}</dt>
      <dd className="text-body text-foreground">{value}</dd>
    </div>
  );
}
