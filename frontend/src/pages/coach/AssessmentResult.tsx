import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, CircleDashed, Plus, Sparkles, Trash2 } from "lucide-react";
import { api, type AssessmentDetail, type CoverageRow } from "@/api/client";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress, Skeleton } from "@/components/ui/misc";
import { InlineAlert, PageHeader } from "@/components/feedback";
import { FIT_LABEL, FitRingLarge, fitBand } from "@/components/fit";
import { useToast } from "@/components/toast";
import { pollEvery } from "@/lib/poll";
import { errorText } from "@/lib/utils";

const KIND_LABEL: Record<CoverageRow["kind"], string> = {
  required_skill: "Required",
  must_have: "Must-have",
  preferred_skill: "Nice to have",
};
// Priority, not alarm: the candidate side never uses red for advice.
const PRIORITY: Record<string, "default" | "secondary" | "outline"> = {
  high: "default",
  medium: "secondary",
  low: "outline",
};

export default function AssessmentResult() {
  const { assessmentId } = useParams();
  const id = Number(assessmentId);
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();

  const { data: a, isLoading, isError, refetch } = useQuery({
    queryKey: ["assessment", id],
    queryFn: () => api.getAssessment(id),
    enabled: !Number.isNaN(id),
    refetchInterval: (q) =>
      pollEvery(`assessment:${id}`, ["pending", "processing"].includes(q.state.data?.status ?? "")),
  });

  const tailor = useMutation({
    mutationFn: () => api.startTailoring(id),
    onSuccess: (t) => {
      qc.invalidateQueries({ queryKey: ["coach-usage"] });
      nav(`/me/tailored/${t.id}`);
    },
    onError: (e) => toast({ tone: "error", message: errorText(e) }),
  });
  const retry = useMutation({
    mutationFn: () => api.retryAssessment(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["assessment", id] }),
    onError: (e) => toast({ tone: "error", message: errorText(e) }),
  });
  const remove = useMutation({
    mutationFn: () => api.deleteAssessment(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["assessments"] });
      nav("/me/assessments");
    },
    onError: (e) => toast({ tone: "error", message: errorText(e) }),
  });

  if (isError)
    return (
      <InlineAlert
        tone="error"
        title="This assessment didn't load"
        action={
          <Button size="sm" variant="secondary" onClick={() => refetch()}>
            Try again
          </Button>
        }
      >
        It may have been deleted, or your connection dropped.
      </InlineAlert>
    );
  if (isLoading || !a) return <Skeleton className="h-64" />;

  const running = a.status === "pending" || a.status === "processing";

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={<Link to="/me/assessments" className="text-link hover:underline">Assessments</Link>}
        title={a.job_title}
        actions={
          <>
            {a.status === "done" &&
              (a.tailored_id ? (
                <Link to={`/me/tailored/${a.tailored_id}`} className={buttonVariants()}>
                  Open tailored CV <ArrowRight aria-hidden />
                </Link>
              ) : (
                <Button onClick={() => tailor.mutate()} loading={tailor.isPending}>
                  <Sparkles aria-hidden /> Tailor my CV for this job
                </Button>
              ))}
            <Button
              variant="quiet-danger"
              size="icon"
              aria-label="Delete this assessment"
              onClick={() => window.confirm("Delete this assessment?") && remove.mutate()}
            >
              <Trash2 aria-hidden />
            </Button>
          </>
        }
      />

      {running && (
        <InlineAlert tone="info" title="Checking your CV against this job…">
          Reading the job's requirements and comparing them with your CV. This usually takes under a minute;
          you can leave this page and come back.
        </InlineAlert>
      )}
      {a.status === "failed" && (
        <InlineAlert
          tone="error"
          title="This check didn't finish"
          action={
            <Button size="sm" variant="secondary" onClick={() => retry.mutate()} loading={retry.isPending}>
              Try again
            </Button>
          }
        >
          {a.error || "Something went wrong on our side."}
        </InlineAlert>
      )}

      {a.status === "done" && <Result a={a} />}
    </div>
  );
}

function Result({ a }: { a: AssessmentDetail }) {
  const fit = a.fit_score == null ? null : Math.round(a.fit_score);
  const before = a.parent_fit_score == null ? null : Math.round(a.parent_fit_score);
  const review = a.review;
  return (
    <>
      <Card className="flex flex-col gap-6 p-6 sm:flex-row sm:items-center">
        <FitRingLarge value={fit} />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-title-sm text-foreground">
            {fit != null ? (
              <>
                {FIT_LABEL[fitBand(fit)]} for this job{" "}
                <span className="tabular font-normal text-muted-foreground">· {fit} / 100</span>
              </>
            ) : (
              "Fit"
            )}
            {before != null && fit != null && (
              <span className={fit > before ? "ml-2 text-success" : "ml-2 text-muted-foreground"}>
                (before tailoring: {before})
              </span>
            )}
          </p>
          {review?.summary && <p className="max-w-prose text-body text-muted-foreground">{review.summary}</p>}
          <p className="text-caption text-muted-foreground">
            We weigh how much of the job's requirements your CV covers ({Math.round(a.match_pct ?? 0)}%) equally
            with a closer read of the whole CV
            {before != null ? ". That closer read can move a few points between checks" : ""}.
          </p>
        </div>
      </Card>

      {review && review.recommendations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>What to change</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-4">
              {review.recommendations.map((r, i) => (
                <li key={i} className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={PRIORITY[r.priority] ?? "secondary"}>{r.priority.charAt(0).toUpperCase() + r.priority.slice(1)} impact</Badge>
                    <span className="text-label font-semibold text-foreground">{r.title}</span>
                  </div>
                  <p className="text-body text-muted-foreground">{r.detail}</p>
                  {r.requirement && <p className="text-caption text-muted-foreground">Helps with: {r.requirement}</p>}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {review && review.strengths.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>What already works</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {review.strengths.map((s, i) => (
                  <li key={i} className="flex gap-2 text-body text-foreground">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden /> {s}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
        {review && review.gaps.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Worth adding</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {review.gaps.map((g, i) => (
                  <li key={i} className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      {/* Neutral marks: a gap is something to add, not a verdict. */}
                      {g.severity === "missing" ? (
                        <Plus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      ) : (
                        <CircleDashed className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      )}
                      <span className="text-label font-semibold text-foreground">{g.requirement}</span>
                      <span className="text-caption text-muted-foreground">
                        {g.severity === "missing" ? "not in your CV yet" : "could be clearer"}
                      </span>
                    </div>
                    <p className="pl-6 text-body text-muted-foreground">{g.advice}</p>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>

      {a.coverage.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Requirement by requirement</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-5">
              {a.coverage.map((c) => (
                <li key={c.requirement} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <span className="text-label font-semibold text-foreground">{c.requirement}</span>
                      <Badge variant="outline">{KIND_LABEL[c.kind]}</Badge>
                    </span>
                    <span className="tabular text-caption text-muted-foreground">
                      {Math.round(c.coverage * 100)}%{c.stated ? " · mentioned" : ""}
                    </span>
                  </div>
                  <Progress value={c.coverage * 100} label={`${c.requirement} coverage`} />
                  {c.evidence && (
                    <p className="line-clamp-2 text-caption text-muted-foreground">
                      From your CV{c.section ? ` (${c.section})` : ""}: “{c.evidence}”
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {a.quick && (
        <Card>
          <CardHeader>
            <CardTitle>Readability for screening tools</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Progress value={a.quick.ats_score} label="Readability" />
            <p className="text-caption text-muted-foreground">{Math.round(a.quick.ats_score)} / 100</p>
            {a.quick.ats_issues.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-body text-foreground">
                {a.quick.ats_issues.map((i, n) => (
                  <li key={n}>{i}</li>
                ))}
              </ul>
            )}
            {(a.keywords.missing?.length ?? 0) > 0 && (
              <p className="text-body text-muted-foreground">
                Job keywords your CV doesn't mention: {a.keywords.missing!.join(", ")}.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
