import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, ClipboardCheck, FileText, Link2, Plus, UserRound, type LucideIcon } from "lucide-react";
import { api, type Guide } from "@/api/client";
import { InlineAlert } from "@/components/feedback";
import { FitBadge } from "@/components/fit";
import { useToast } from "@/components/toast";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { useAuth } from "@/context/auth";
import { firstName } from "@/lib/people";
import { pollEvery } from "@/lib/poll";
import { cn, errorText } from "@/lib/utils";
import { useCvUpload } from "./cv-upload";
import { CvWays } from "./cv-ways";
import { AssessmentStatusBadge, dateFmt } from "./shared";

type StepId = Exclude<keyof Guide, "assessment_id">;
interface Step {
  id: StepId;
  title: string;
  why: string;
  button: string;
  time: string;
  icon: LucideIcon;
  optional?: boolean;
}
const STEPS: Step[] = [
  { id: "cv", title: "Add your CV", why: "Make a new one, or upload the one you have.", button: "", time: "", icon: FileText },
  { id: "profile", title: "Finish your profile from your CV", why: "We read your CV and suggest your jobs, education and skills. You check it before anything is saved.", button: "Fill my profile", time: "About 3 minutes", icon: UserRound },
  { id: "check", title: "Check your CV for a job", why: "Paste a job you like and see what your CV shows, what's missing and why.", button: "Check a job", time: "About 2 minutes", icon: ClipboardCheck },
  { id: "tailor", title: "Tailor your CV to that job", why: "Clearer wording for the job, in your own layout. You approve each change, then save the new version.", button: "Tailor my CV", time: "About 5 minutes", icon: FileText },
  { id: "share", title: "Share your profile", why: "Turn on your link and choose what people see. You can switch it off any time.", button: "Choose what people see", time: "About a minute", icon: Link2, optional: true },
];

/** A job seeker's first page: the next step until they're set up, then what they use most. */
export default function Home() {
  const { user, updateMe } = useAuth();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const { data: guide, isError, refetch } = useQuery({ queryKey: ["guide"], queryFn: api.guide, staleTime: 0 });
  const hidden = !!user?.guide_hidden;
  const next = guide && STEPS.find((s) => !guide[s.id]);
  const left = guide ? STEPS.filter((s) => !s.optional && !guide[s.id]).length : 0;

  async function hide(guide_hidden: boolean) {
    setSaving(true);
    try {
      updateMe(await api.updateMe({ guide_hidden }));
      if (guide_hidden) toast({ tone: "info", message: "The guide is hidden.", action: { label: "Undo", onClick: () => void hide(false) } });
    } catch (e) {
      toast({ tone: "error", message: errorText(e) });
    } finally {
      setSaving(false);
    }
  }

  const line = !guide
    ? ""
    : hidden || !next
      ? "What would you like to do today?"
      : left
        ? `${left} ${left === 1 ? "step" : "steps"} to go until you're ready to apply.`
        : "You're ready to apply. One more thing, if you like.";

  return (
    <div className="mx-auto max-w-[960px] space-y-6">
      <div>
        <h1 className="text-title-lg text-foreground [overflow-wrap:anywhere]">Hello{user?.name && `, ${firstName(user.name)}`}</h1>
        <p className="mt-1 min-h-6 text-body text-muted-foreground">{line}</p>
      </div>
      {!guide ? (
        isError ? (
          <InlineAlert
            tone="error"
            title="Your steps didn't load"
            action={
              <Button size="sm" variant="secondary" onClick={() => void refetch()}>
                Try again
              </Button>
            }
          >
            Check your connection and try again.
          </InlineAlert>
        ) : (
          <div role="status" aria-label="Loading" className="space-y-6">
            <Skeleton className="h-48 rounded-xl" />
            <Skeleton className="h-80 rounded-xl" />
          </div>
        )
      ) : next && !hidden ? (
        <>
          {next.id === "cv" ? <AddCv step={next} /> : <NextStep key={next.id} step={{ ...next, id: next.id }} guide={guide} />}
          <section aria-labelledby="first-steps" className="rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between gap-3 px-5 pb-1 pt-4 sm:px-6">
              <h2 id="first-steps" className="font-sans text-title-sm text-foreground">
                Your first steps
              </h2>
              <Button variant="ghost" className="-mr-2 px-3 text-muted-foreground" disabled={saving} onClick={() => void hide(true)}>
                Hide this guide
              </Button>
            </div>
            <ol className="divide-y divide-border px-5 pb-2 sm:px-6">
              <Row state="done" title="Create your account" />
              <Row state="done" title="Tell us about you" />
              {STEPS.map((s) => (
                <Row key={s.id} state={guide[s.id] ? "done" : s === next ? "next" : "later"} title={s.title} optional={s.optional} time={s.time} />
              ))}
            </ol>
          </section>
        </>
      ) : (
        <Everyday onShowGuide={next && !saving ? () => void hide(false) : undefined} />
      )}
    </div>
  );
}

const INK_BUTTON =
  "inline-flex h-[52px] items-center justify-center gap-2 rounded-md bg-[#17153B] px-6 text-body font-semibold text-[#FBF8F4] transition-colors duration-quick hover:bg-[#2E2B45] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17153B] focus-visible:ring-offset-2 focus-visible:ring-offset-primary";

/** The first step: both ways to a CV, neither ahead of the other. */
function AddCv({ step }: { step: Step }) {
  const upload = useCvUpload();
  return (
    <section aria-labelledby="next-step" className="come-in">
      <h2 id="next-step" className="text-title-md text-foreground">
        {step.title}
      </h2>
      <p className="mb-4 mt-1 text-body text-copy">{step.why}</p>
      <CvWays upload={upload} />
      {upload.error && (
        <InlineAlert className="mt-4" tone="error" title="That file didn't upload">
          {upload.error}
        </InlineAlert>
      )}
    </section>
  );
}

function NextStep({ step, guide }: { step: Step & { id: Exclude<StepId, "cv"> }; guide: Guide }) {
  const nav = useNavigate();
  const open: Record<Exclude<StepId, "cv">, () => void> = {
    profile: () => nav("/me/profile", { state: { open: "fill" } }),
    check: () => nav("/me/assess"),
    tailor: () => nav(`/me/assessments/${guide.assessment_id}`),
    share: () => nav("/me/profile", { state: { open: "share" } }),
  };
  return (
    <section aria-labelledby="next-step" className="come-in rounded-xl bg-primary p-6 text-primary-foreground sm:p-8">
      <div className="flex items-start justify-between gap-6">
        <div>
          <h2 id="next-step" className="text-title-lg">
            {step.title}
          </h2>
          <p className="mt-2 max-w-[52ch] text-body-lg">{step.why}</p>
        </div>
        <step.icon className="hidden h-16 w-16 shrink-0 sm:block" strokeWidth={1.25} aria-hidden />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className={INK_BUTTON} onClick={open[step.id]}>
          {step.button}
          <ArrowRight className="h-5 w-5" aria-hidden />
        </button>
        <span className="text-label">{step.time}</span>
      </div>
    </section>
  );
}

function Row({ state, title, optional, time }: { state: "done" | "next" | "later"; title: string; optional?: boolean; time?: string }) {
  return (
    <li aria-current={state === "next" ? "step" : undefined} className="flex min-h-[52px] items-center gap-3.5 py-2">
      <span
        aria-hidden
        className={cn(
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
          state === "done" ? "bg-success-tint text-success" : state === "next" ? "border-2 border-foreground" : "border-2 border-border"
        )}
      >
        {state === "done" ? <Check className="h-4 w-4" strokeWidth={2.75} /> : state === "next" && <span className="h-2.5 w-2.5 rounded-full bg-foreground" />}
      </span>
      <span className={cn("text-body", state === "next" ? "font-semibold text-foreground" : state === "done" ? "text-muted-foreground" : "text-copy")}>
        {title}
        {optional && <span className="font-normal text-muted-foreground"> (optional)</span>}
      </span>
      <span className="ml-auto shrink-0 text-caption text-muted-foreground">
        {state === "done" ? "Done" : state === "next" ? "Next" : <span className="hidden sm:inline">{time}</span>}
      </span>
    </li>
  );
}

/** Home once the guide is finished or hidden. */
function Everyday({ onShowGuide }: { onShowGuide?: () => void }) {
  const upload = useCvUpload();
  const { data: usage } = useQuery({ queryKey: ["coach-usage"], queryFn: api.coachUsage });
  const { data: checks, isError } = useQuery({
    queryKey: ["assessments"],
    queryFn: () => api.listAssessments(),
    refetchInterval: (q) =>
      pollEvery("assessments", (q.state.data ?? []).some((a) => a.status === "pending" || a.status === "processing")),
  });
  return (
    <>
      <div className="come-in grid gap-4 md:grid-cols-[1.4fr_1fr]">
        <section aria-labelledby="another" className="rounded-xl bg-accent p-6 sm:p-7">
          <h2 id="another" className="text-title-md text-foreground">
            Found a job you like?
          </h2>
          <p className="mb-5 mt-1.5 text-body-lg text-copy">See how your CV fits it before you apply.</p>
          <Link to="/me/assess" className={buttonVariants({ size: "lg" })}>
            <Plus aria-hidden /> Check my CV for a job
          </Link>
        </section>
        <section aria-labelledby="month" className="rounded-xl border border-border bg-card p-6">
          <h2 id="month" className="font-sans text-title-sm text-foreground">
            Free this month
          </h2>
          {usage ? (
            <dl className="mt-3 space-y-2 text-body text-copy">
              <Used label="CV checks used" used={usage.assessments_used} limit={usage.assessments_limit} />
              <Used label="Tailorings used" used={usage.tailorings_used} limit={usage.tailorings_limit} />
              <Used label="CV improvements used" used={usage.improvements_used} limit={usage.improvements_limit} />
            </dl>
          ) : (
            <Skeleton className="mt-3 h-14" />
          )}
        </section>
        <div className="md:col-span-2">
          <CvWays upload={upload} />
          {upload.error && (
            <InlineAlert className="mt-4" tone="error" title="That file didn't upload">
              {upload.error}
            </InlineAlert>
          )}
        </div>
        <section aria-labelledby="latest" className="rounded-xl border border-border bg-card p-6 md:col-span-2">
          <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
            <h2 id="latest" className="font-sans text-title-sm text-foreground">
              Latest checks
            </h2>
            {!!checks?.length && (
              <Link to="/me/assessments" className="inline-flex min-h-8 items-center text-label text-link hover:underline">
                See all
              </Link>
            )}
          </div>
          {isError ? (
            <p className="text-body text-muted-foreground">Your checks didn&apos;t load. Refresh the page to try again.</p>
          ) : !checks ? (
            <Skeleton className="h-16" />
          ) : checks.length === 0 ? (
            <p className="text-body text-muted-foreground">No checks yet. Paste a job you like to see your first one.</p>
          ) : (
            <ul className="divide-y divide-border">
              {checks.slice(0, 3).map((c) => (
                <li key={c.id}>
                  <Link
                    to={`/me/assessments/${c.id}`}
                    className="-mx-2 flex min-h-[60px] flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md px-2 py-2.5 transition-colors hover:bg-secondary"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-label font-semibold text-foreground">{c.job_title}</span>
                      <span className="block text-caption text-muted-foreground">{dateFmt.format(new Date(c.created_at))}</span>
                    </span>
                    {c.status === "done" ? <FitBadge value={c.fit_score == null ? null : Math.round(c.fit_score)} /> : <AssessmentStatusBadge status={c.status} />}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {onShowGuide && (
        <Button variant="ghost" className="-ml-3 px-3 text-muted-foreground" onClick={onShowGuide}>
          Show my first steps
        </Button>
      )}
    </>
  );
}

function Used({ label, used, limit }: { label: string; used: number; limit: number }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{label}</dt>
      <dd className="tabular font-semibold text-foreground">
        {used} of {limit}
      </dd>
    </div>
  );
}
