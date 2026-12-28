import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Plus, Search as SearchIcon, Trash2 } from "lucide-react";
import { api, type Job, type JobStatus } from "@/api/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label, Skeleton } from "@/components/ui/misc";
import { EmptyState, InlineAlert, PageHeader } from "@/components/feedback";
import { JOB_STATUS } from "@/components/job-layout";
import { useToast } from "@/components/toast";
import { cn, errorText } from "@/lib/utils";

type Filter = "all" | JobStatus;
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "ready", label: "Open" },
  { key: "draft", label: "Drafts" },
  { key: "archived", label: "Closed" },
];

const friendly = (e: unknown) => errorText(e);

export default function JobsList() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [jd, setJd] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [confirmId, setConfirmId] = useState<number | null>(null);

  const { data: jobs = [], isLoading, isError, refetch } = useQuery({ queryKey: ["jobs"], queryFn: api.listJobs });
  const { data: health } = useQuery({ queryKey: ["health"], queryFn: api.health, staleTime: 60_000 });

  const create = useMutation({
    mutationFn: () => api.createJob(title.trim(), jd),
    onSuccess: (job) => {
      qc.invalidateQueries({ queryKey: ["jobs"] });
      toast({ tone: "success", message: `${job.title} is set up. Next, tell us what matters for this role.` });
      nav(`/app/jobs/${job.id}/settings`);
    },
  });

  const remove = useMutation({
    mutationFn: (j: Job) => api.deleteJob(j.id),
    onSuccess: (_r, j) => {
      qc.invalidateQueries({ queryKey: ["jobs"] });
      qc.invalidateQueries({ queryKey: ["overview"] });
      setConfirmId(null);
      toast({ tone: "success", message: `Deleted ${j.title}.` });
    },
    onError: (e) => toast({ tone: "error", message: `Couldn't delete that role: ${friendly(e)}` }),
  });

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs
      .filter((j) => filter === "all" || j.status === filter)
      .filter((j) => !q || j.title.toLowerCase().includes(q));
  }, [jobs, filter, query]);

  const form = (
    <section aria-labelledby="new-role-h" className="space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5">
      <div>
        <h2 id="new-role-h" className="text-title-md text-foreground">Quick add a role</h2>
        <p className="text-body text-muted-foreground">
          Prefer to be guided?{" "}
          <Link to="/onboarding" className="text-link hover:underline">Use the step-by-step setup</Link>.
        </p>
      </div>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) create.mutate();
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="job-title">Role title</Label>
          <Input id="job-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Senior Backend Engineer" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="job-jd">
            Job description <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <p id="job-jd-help" className="text-caption text-muted-foreground">
            Paste it now and we'll pick out the skills that matter. You can also add it later.
          </p>
          <Textarea id="job-jd" aria-describedby="job-jd-help" value={jd} onChange={(e) => setJd(e.target.value)} placeholder="Paste the full description…" />
        </div>
        {create.isError && (
          <InlineAlert tone="error" title="That role wasn't created">
            {friendly(create.error)}. Your text is still here, so you can try again.
          </InlineAlert>
        )}
        <div className="flex gap-2">
          <Button type="submit" loading={create.isPending} disabled={!title.trim()}>
            {create.isPending ? "Creating…" : "Create role"}
          </Button>
          {jobs.length > 0 && (
            <Button type="button" variant="ghost" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
          )}
        </div>
      </form>
    </section>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roles"
        description="Everyone you're hiring for, in one place."
        actions={
          jobs.length > 0 &&
          !showForm && (
            <Button onClick={() => setShowForm(true)}>
              <Plus aria-hidden /> Add a role
            </Button>
          )
        }
      />

      {health && !health.llm_enabled && (
        <InlineAlert tone="info" title="Automatic matching is switched off">
          CVs are still read and compared by keyword, but detailed fit explanations and skill extraction need matching turned on by whoever runs your Orbit Talent workspace.
        </InlineAlert>
      )}

      {isError && (
        <InlineAlert tone="error" title="Your roles didn't load" action={<Button size="sm" variant="secondary" onClick={() => refetch()}>Try again</Button>}>
          Check your connection and try again.
        </InlineAlert>
      )}

      {(showForm || (!isLoading && jobs.length === 0)) && form}

      {isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full rounded-lg" />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <EmptyState title="No roles yet" illustration>
          Start with the one you're hiring for most urgently. You can add the rest any time.
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search roles" aria-label="Search roles" className="pl-9" />
            </div>
            <div role="group" aria-label="Filter by status" className="flex gap-1.5 overflow-x-auto">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={filter === f.key}
                  onClick={() => setFilter(f.key)}
                  className={cn(
                    "h-11 shrink-0 rounded-full border px-4 text-label transition-colors duration-quick",
                    filter === f.key
                      ? "border-foreground bg-foreground text-background"
                      : "border-input bg-card text-foreground hover:bg-secondary"
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {shown.length === 0 ? (
            <EmptyState
              illustration={false}
              title="No roles match"
              action={<Button variant="secondary" onClick={() => { setFilter("all"); setQuery(""); }}>Clear filters</Button>}
            >
              Try a different search or status.
            </EmptyState>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {shown.map((j) => (
                <li key={j.id} className="relative rounded-lg border border-border bg-card p-4 transition-shadow duration-quick hover:shadow-raised focus-within:shadow-raised">
                  {confirmId === j.id ? (
                    <div role="alertdialog" aria-labelledby={`del-${j.id}`} className="space-y-3">
                      <p id={`del-${j.id}`} className="text-label font-semibold text-foreground">
                        Delete {j.title} and its {j.candidate_count} {j.candidate_count === 1 ? "candidate" : "candidates"}?
                      </p>
                      <p className="text-caption text-muted-foreground">This can't be undone.</p>
                      <div className="flex gap-2">
                        {/* Focus moves to the safe choice in the confirmation the person just opened. */}
                        {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
                        <Button size="sm" variant="ghost" autoFocus onClick={() => setConfirmId(null)} disabled={remove.isPending}>
                          Keep it
                        </Button>
                        <Button size="sm" variant="danger" loading={remove.isPending} onClick={() => remove.mutate(j)}>
                          Delete role
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <Link
                          to={`/app/jobs/${j.id}/candidates`}
                          className="line-clamp-2 text-title-sm text-foreground after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:outline-none"
                        >
                          {j.title}
                        </Link>
                        <div className="relative z-10 flex shrink-0 items-center gap-1">
                          <Badge variant={JOB_STATUS[j.status].variant}>{JOB_STATUS[j.status].label}</Badge>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label={`Delete ${j.title}`}
                            title="Delete role"
                            onClick={() => setConfirmId(j.id)}
                            className="text-muted-foreground hover:text-danger"
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        </div>
                      </div>
                      <p className="mt-1 text-caption text-muted-foreground">
                        {j.candidate_count} {j.candidate_count === 1 ? "person" : "people"} · added{" "}
                        {new Date(j.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                      </p>
                      <span className="mt-3 inline-flex items-center gap-1 text-label font-semibold text-link">
                        Review people <ArrowRight className="h-4 w-4" aria-hidden />
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {jobs.length > 0 && !showForm && (
        <p className="text-caption text-muted-foreground">
          Want a guided setup?{" "}
          <Link to="/onboarding" className={cn(buttonVariants({ variant: "link" }), "text-caption")}>
            Set up a role step by step
          </Link>
        </p>
      )}
    </div>
  );
}
