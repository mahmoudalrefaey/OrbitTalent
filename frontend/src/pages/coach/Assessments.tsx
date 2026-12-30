import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import { EmptyState, InlineAlert, PageHeader } from "@/components/feedback";
import { FitBadge } from "@/components/fit";
import { pollEvery } from "@/lib/poll";
import { AssessmentStatusBadge, cvName, dateFmt } from "./shared";

export default function Assessments() {
  const { data: list = [], isLoading, isError } = useQuery({
    queryKey: ["assessments"],
    queryFn: () => api.listAssessments(),
    refetchInterval: (q) =>
      pollEvery(
        "assessments",
        (q.state.data ?? []).some((a) => a.status === "pending" || a.status === "processing")
      ),
  });
  const { data: cvs = [], isSuccess: cvsKnown } = useQuery({ queryKey: ["cvs"], queryFn: api.listCVs });
  const byId = new Map(cvs.map((c) => [c.id, c]));
  const noCv = cvsKnown && cvs.length === 0;
  const check = (
    <Link to="/me/assess" className={buttonVariants()}>
      Check my CV for a job
    </Link>
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title="Assessments"
        description="Every job you've checked your CV against."
        actions={list.length > 0 && check}
      />
      {isError ? (
        <InlineAlert tone="error" title="Your assessments didn't load">
          Check your connection and try again.
        </InlineAlert>
      ) : isLoading ? (
        <Skeleton className="h-24" />
      ) : list.length === 0 ? (
        <EmptyState title="No assessments yet" action={noCv ? <Link to="/me/cvs" className={buttonVariants()}>Add my CV</Link> : check}>
          {noCv ? "Add your CV first. Then paste a job you like to see how well they match." : "Pick a CV and paste a job description to see how well they match."}
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {list.map((a) => {
            const cv = byId.get(a.cv_document_id);
            return (
              <li key={a.id}>
                <Link to={`/me/assessments/${a.id}`} className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Card className="flex flex-col gap-3 p-4 transition-colors hover:bg-secondary/50 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-label font-semibold text-foreground">{a.job_title}</span>
                        {a.status !== "done" && <AssessmentStatusBadge status={a.status} />}
                        {a.parent_id && <span className="text-caption text-muted-foreground">Re-check after tailoring</span>}
                      </div>
                      <p className="text-caption text-muted-foreground">
                        {cv ? cvName(cv) : "CV"} · {dateFmt.format(new Date(a.created_at))}
                      </p>
                    </div>
                    {a.status === "done" && <FitBadge value={a.fit_score == null ? null : Math.round(a.fit_score)} />}
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
