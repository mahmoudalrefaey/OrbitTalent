import { Link } from "react-router";
import { useQueries, useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarClock, FileWarning, Plus, Sparkles } from "lucide-react";
import { api, type Candidate, type JobSummary } from "@/api/client";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/misc";
import { EmptyState, InlineAlert } from "@/components/feedback";
import { candidateFit, fitBand } from "@/components/fit";
import { JOB_STATUS } from "@/components/job-layout";
import { useAuth } from "@/context/auth";
import { cn } from "@/lib/utils";

/** "Today" (REDESIGN_BLUEPRINT §4.1): what needs me right now? */

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

interface Todo {
  key: string;
  icon: typeof Sparkles;
  text: React.ReactNode;
  action: string;
  to: string;
}

function todosFor(job: JobSummary, cands: Candidate[]): Todo[] {
  const out: Todo[] = [];
  const fresh = cands.filter(
    (c) =>
      ["new", "ai_screened", "qualified"].includes(c.stage) &&
      c.score_status === "scored" &&
      (() => {
        const f = candidateFit(c);
        return f != null && ["strong", "good"].includes(fitBand(f));
      })()
  );
  if (fresh.length)
    out.push({
      key: `fresh-${job.id}`,
      icon: Sparkles,
      text: (
        <>
          <strong className="font-semibold text-foreground">{fresh.length} strong or good {fresh.length === 1 ? "fit is" : "fits are"}</strong>{" "}
          waiting for <em className="not-italic text-foreground">{job.title}</em>
        </>
      ),
      action: "Review",
      to: `/app/jobs/${job.id}/candidates?view=new`,
    });
  const interviewing = cands.filter((c) => c.stage === "interview_scheduled").length;
  if (interviewing)
    out.push({
      key: `int-${job.id}`,
      icon: CalendarClock,
      text: (
        <>
          <strong className="font-semibold text-foreground">{interviewing} {interviewing === 1 ? "interview" : "interviews"}</strong>{" "}
          scheduled for <em className="not-italic text-foreground">{job.title}</em>
        </>
      ),
      action: "See who",
      to: `/app/jobs/${job.id}/candidates?view=interviewing`,
    });
  const failed = cands.filter((c) => c.score_status === "failed").length;
  if (failed)
    out.push({
      key: `fail-${job.id}`,
      icon: FileWarning,
      text: (
        <>
          <strong className="font-semibold text-foreground">{failed} {failed === 1 ? "CV" : "CVs"}</strong> couldn't be read for{" "}
          <em className="not-italic text-foreground">{job.title}</em>
        </>
      ),
      action: "Fix",
      to: `/app/jobs/${job.id}/candidates`,
    });
  return out;
}

export default function Dashboard() {
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["overview"],
    queryFn: () => api.overview(),
  });

  const open = (data?.jobs ?? []).filter((j) => j.status !== "archived").slice(0, 6);
  const lists = useQueries({
    queries: open.map((j) => ({
      queryKey: ["candidates", j.id],
      queryFn: () => api.listCandidates(j.id),
    })),
  });
  const todos = open.flatMap((j, i) => todosFor(j, lists[i]?.data ?? [])).slice(0, 5);
  const listsLoading = lists.some((l) => l.isLoading);
  const topGap = data?.top_missing_skills[0];
  const firstName = user?.name?.trim().split(" ")[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-caption text-muted-foreground">
            {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
          </p>
          <h1 className="text-title-lg text-foreground">
            {greeting()}
            {firstName ? `, ${firstName}` : ""}
          </h1>
        </div>
        <Link to="/onboarding" className={cn(buttonVariants())}>
          <Plus aria-hidden /> Set up a role
        </Link>
      </div>

      {isError ? (
        <InlineAlert tone="error" title="Today didn't load" action={<button className="text-label font-semibold text-link hover:underline" onClick={() => refetch()}>Try again</button>}>
          Check your connection and try again.
        </InlineAlert>
      ) : isLoading || !data ? (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full rounded-lg" />
          <Skeleton className="h-16 w-full rounded-lg" />
          <Skeleton className="h-40 w-full rounded-lg" />
        </div>
      ) : data.jobs.length === 0 ? (
        <EmptyState
          title="Let's set up your first role"
          action={<Link to="/onboarding" className={buttonVariants({ size: "lg" })}>Set up a role</Link>}
        >
          Tell us who you're hiring for, add a few CVs, and we'll show you who fits best, and why. It takes about two minutes.
        </EmptyState>
      ) : (
        <>
          <section aria-labelledby="todo-h" className="space-y-3">
            <h2 id="todo-h" className="text-title-md text-foreground">Needs you</h2>
            {listsLoading ? (
              <Skeleton className="h-16 w-full rounded-lg" />
            ) : todos.length === 0 ? (
              <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sunflower-tint text-sunflower-foreground" aria-hidden>
                  ✓
                </span>
                <p className="text-body text-foreground">You're all caught up. New candidates will appear here.</p>
              </div>
            ) : (
              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                {todos.map((t) => (
                  <li key={t.key} className="flex items-center gap-3 px-4 py-3">
                    <t.icon className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                    <p className="min-w-0 flex-1 text-body text-muted-foreground">{t.text}</p>
                    <Link to={t.to} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                      {t.action}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="roles-h" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="roles-h" className="text-title-md text-foreground">Your open roles</h2>
              <Link to="/app/jobs" className="text-label text-link hover:underline">See all roles</Link>
            </div>
            <ul className="grid gap-3 md:grid-cols-2">
              {open.map((j, i) => {
                const cands = lists[i]?.data ?? [];
                const strong = cands.filter((c) => {
                  const f = c.score_status === "scored" ? candidateFit(c) : null;
                  return f != null && fitBand(f) === "strong";
                }).length;
                return (
                  <li key={j.id} className="relative rounded-lg border border-border bg-card p-4 transition-shadow duration-quick hover:shadow-raised focus-within:shadow-raised">
                    <div className="flex items-start justify-between gap-3">
                      <Link
                        to={`/app/jobs/${j.id}/candidates`}
                        className="text-title-sm text-foreground after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:outline-none"
                      >
                        {j.title}
                      </Link>
                      <Badge variant={JOB_STATUS[j.status].variant}>{JOB_STATUS[j.status].label}</Badge>
                    </div>
                    <p className="mt-1 text-caption text-muted-foreground">
                      {j.total_candidates} {j.total_candidates === 1 ? "person" : "people"}
                      {strong ? ` · ${strong} strong ${strong === 1 ? "fit" : "fits"}` : ""}
                      {j.hired ? ` · ${j.hired} hired` : ""}
                    </p>
                    <span className="mt-3 inline-flex items-center gap-1 text-label font-semibold text-link">
                      Review people <ArrowRight className="h-4 w-4" aria-hidden />
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          {topGap && (
            <aside className="flex items-start gap-3 rounded-lg bg-accent px-4 py-3 text-accent-foreground">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
              <p className="text-body text-foreground">
                <span className="font-semibold">{topGap.keyword}</span> is the skill people most often don't list
                {topGap.pct ? ` (${Math.round(topGap.pct)}% across your roles)` : ""}.
                {topGap.required && " If it can be learned on the job, making it a nice-to-have could widen your pool."}
              </p>
            </aside>
          )}
        </>
      )}
    </div>
  );
}
