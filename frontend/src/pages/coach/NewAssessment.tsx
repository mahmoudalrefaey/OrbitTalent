import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";
import { Select } from "@/components/ui/select";
import { EmptyState, InlineAlert, PageHeader } from "@/components/feedback";
import { errorText } from "@/lib/utils";
import { cvName } from "./shared";

const MIN_JD = 80;

export default function NewAssessment() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const { data: cvs = [], isLoading } = useQuery({ queryKey: ["cvs"], queryFn: api.listCVs });
  const { data: usage } = useQuery({ queryKey: ["coach-usage"], queryFn: api.coachUsage });
  const usable = cvs.filter((c) => c.parse_status !== "failed");

  // The person's pick wins; until then, the CV named in ?cv= (if usable) or the first one.
  const [picked, setCvId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [jd, setJd] = useState("");
  const [touched, setTouched] = useState(false);

  const wanted = Number(params.get("cv"));
  const cvId: number | null =
    picked ?? (usable.some((c) => c.id === wanted) ? wanted : (usable[0]?.id ?? null));

  const create = useMutation({
    mutationFn: () => api.createAssessment({ cv_id: cvId!, job_title: title.trim(), jd_text: jd.trim() }),
    onSuccess: (a) => {
      qc.invalidateQueries({ queryKey: ["assessments"] });
      qc.invalidateQueries({ queryKey: ["coach-usage"] });
      nav(`/me/assessments/${a.id}`);
    },
  });

  const titleError = title.trim().length < 2 ? "Add the job title" : null;
  const jdError =
    jd.trim().length < MIN_JD ? `Paste the full job description (at least ${MIN_JD} characters)` : null;
  const left = usage ? usage.assessments_limit - usage.assessments_used : null;

  function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (titleError || jdError || cvId == null) return;
    create.mutate();
  }

  if (!isLoading && usable.length === 0)
    return (
      <div className="space-y-8">
        <PageHeader title="Check my CV for a job" />
        <EmptyState
          title="Upload a CV first"
          action={
            <Link to="/me/cvs" className={buttonVariants()}>
              Go to My CVs
            </Link>
          }
        >
          We compare your CV with the job description, so we need your CV first.
        </EmptyState>
      </div>
    );

  return (
    <div className="space-y-8">
      <PageHeader
        title="Check my CV for a job"
        description="Paste a job description. We'll show what your CV already covers, what's missing, and what to change."
      />
      <Card className="p-5">
        <form onSubmit={submit} noValidate className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="a-cv">CV</Label>
            <Select
              id="a-cv"
              className="w-full"
              value={cvId ?? ""}
              onChange={(e) => setCvId(Number(e.target.value))}
            >
              {usable.map((c) => (
                <option key={c.id} value={c.id}>
                  {cvName(c)}
                  {c.parse_status === "pending" ? " (still reading)" : ""}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="a-title">Job title</Label>
            <Input
              id="a-title"
              placeholder="e.g. Senior Backend Engineer"
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-invalid={touched && !!titleError}
              aria-describedby={touched && titleError ? "a-title-error" : undefined}
            />
            {touched && titleError && (
              <p id="a-title-error" className="text-caption text-danger">
                {titleError}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="a-jd">Job description</Label>
            <Textarea
              id="a-jd"
              rows={12}
              maxLength={30000}
              placeholder="Paste the whole description, including requirements and responsibilities."
              value={jd}
              onChange={(e) => setJd(e.target.value)}
              aria-invalid={touched && !!jdError}
              aria-describedby="a-jd-help"
            />
            <p id="a-jd-help" className={touched && jdError ? "text-caption text-danger" : "text-caption text-muted-foreground"}>
              {touched && jdError ? jdError : `${jd.trim().length.toLocaleString()} characters`}
            </p>
          </div>
          {create.isError && (
            <InlineAlert tone="error" title="We couldn't start the check">
              {errorText(create.error)}
            </InlineAlert>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" loading={create.isPending} disabled={left === 0}>
              Check my CV
            </Button>
            {left != null && (
              <span className="text-caption text-muted-foreground">
                {left > 0
                  ? `${left} free check${left === 1 ? "" : "s"} left this month`
                  : "You've used this month's free checks. They reset on the 1st."}
              </span>
            )}
          </div>
        </form>
      </Card>
    </div>
  );
}
