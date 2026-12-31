import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FilePlus2, FileText, Pencil, RotateCcw, Trash2, Upload } from "lucide-react";
import { api, type CV } from "@/api/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label, Skeleton } from "@/components/ui/misc";
import { InlineAlert, PageHeader } from "@/components/feedback";
import { useToast } from "@/components/toast";
import { pollEvery } from "@/lib/poll";
import { cn, errorText } from "@/lib/utils";
import { useCvUpload } from "./cv-upload";
import { CvWays } from "./cv-ways";
import { CVStatus, cvName, dateFmt, fileSize } from "./shared";

export default function MyCVs() {
  const qc = useQueryClient();
  const toast = useToast();
  const [label, setLabel] = useState("");
  const upload = useCvUpload({ label, onDone: () => setLabel("") });

  const { data: cvs = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["cvs"],
    queryFn: api.listCVs,
    refetchInterval: (q) =>
      pollEvery("cvs", (q.state.data ?? []).some((c) => c.parse_status === "pending")),
  });
  const empty = !isLoading && !isError && cvs.length === 0;
  const { data: usage } = useQuery({ queryKey: ["coach-usage"], queryFn: api.coachUsage });

  const remove = useMutation({
    mutationFn: (cv: CV) => api.deleteCV(cv.id),
    onSuccess: (_r, cv) => {
      qc.invalidateQueries({ queryKey: ["cvs"] });
      qc.invalidateQueries({ queryKey: ["assessments"] });
      toast({ tone: "success", message: `Deleted ${cvName(cv)} and its assessments.` });
    },
    onError: (e) => toast({ tone: "error", message: errorText(e) }),
  });

  const retry = useMutation({
    mutationFn: (cv: CV) => api.retryCV(cv.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cvs"] }),
    onError: (e) => toast({ tone: "error", message: errorText(e) }),
  });

  const rename = useMutation({
    mutationFn: ({ cv, name }: { cv: CV; name: string }) => api.renameCV(cv.id, name || null),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cvs"] }),
    onError: (e) => toast({ tone: "error", message: errorText(e) }),
  });

  return (
    <div className="space-y-8">
      <PageHeader
        title="My CVs"
        description="Make a new CV or upload the one you have, then check it against any job you're interested in. Only you can see your CVs."
        actions={
          cvs.length > 0 && (
            <>
              <Link to="/me/cvs/new" className={buttonVariants({ variant: "secondary" })}>
                <FilePlus2 aria-hidden /> Make a CV
              </Link>
              <Link to="/me/assess" className={buttonVariants()}>
                Check my CV for a job
              </Link>
            </>
          )
        }
      />

      {empty ? (
        <div>
          <CvWays upload={upload} />
          {upload.error && (
            <InlineAlert className="mt-4" tone="error" title="That file didn't upload">
              {upload.error}
            </InlineAlert>
          )}
        </div>
      ) : (
        <Card className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="cv-label">
                Name it <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="cv-label"
                placeholder="e.g. Backend CV, 2026"
                maxLength={120}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>
            <div>
              {upload.input}
              <Button variant="secondary" onClick={upload.pick} loading={upload.busy}>
                <Upload aria-hidden /> Upload a CV
              </Button>
            </div>
          </div>
          <p className="text-caption text-muted-foreground">
            PDF or Word (.docx), up to 5 MB. Your layout stays exactly as it is when we suggest changes.
          </p>
          {upload.error && (
            <InlineAlert tone="error" title="That file didn't upload">
              {upload.error}
            </InlineAlert>
          )}
        </Card>
      )}

      {usage && !empty && (
        <p className="text-caption text-muted-foreground">
          This month: {usage.assessments_used} of {usage.assessments_limit} free checks and{" "}
          {usage.tailorings_used} of {usage.tailorings_limit} tailorings used.
        </p>
      )}

      {isError ? (
        <InlineAlert
          tone="error"
          title="Your CVs didn't load"
          action={
            <Button size="sm" variant="secondary" onClick={() => refetch()}>
              Try again
            </Button>
          }
        >
          Check your connection and try again.
        </InlineAlert>
      ) : isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : empty ? null : (
        <ul className="space-y-3" aria-label="Your CVs">
          {cvs.map((cv) => (
            <CVRow
              key={cv.id}
              cv={cv}
              onDelete={() => {
                if (window.confirm(`Delete ${cvName(cv)}? Its assessments and tailored versions go too.`))
                  remove.mutate(cv);
              }}
              onRetry={() => retry.mutate(cv)}
              onRename={(name) => rename.mutate({ cv, name })}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function CVRow({
  cv,
  onDelete,
  onRetry,
  onRename,
}: {
  cv: CV;
  onDelete: () => void;
  onRetry: () => void;
  onRename: (name: string) => void;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(cv.label ?? "");
  return (
    <li>
      <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
        <FileText className="hidden h-8 w-8 shrink-0 text-muted-foreground sm:block" aria-hidden />
        <div className="min-w-0 flex-1 space-y-1">
          {editing ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                onRename(name.trim());
                setEditing(false);
              }}
            >
              <Input
                aria-label="CV name"
                // Focus moves into the rename field the person just opened.
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-9"
              />
              <Button size="sm" type="submit">
                Save
              </Button>
              <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-label font-semibold text-foreground">{cvName(cv)}</span>
              <CVStatus cv={cv} />
              {cv.derived_from_id && <span className="text-caption text-muted-foreground">Tailored version</span>}
            </div>
          )}
          <p className="text-caption text-muted-foreground">
            {cv.label ? `${cv.filename} · ` : ""}
            {cv.kind.toUpperCase()} · {fileSize(cv.size_bytes)}
            {cv.page_count ? ` · ${cv.page_count} page${cv.page_count === 1 ? "" : "s"}` : ""} · added{" "}
            {dateFmt.format(new Date(cv.created_at))}
          </p>
          {cv.parse_status === "failed" && cv.parse_error && (
            <p className="text-caption text-danger">{cv.parse_error}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {cv.parse_status === "parsed" && (
            <Link to={`/me/assess?cv=${cv.id}`} className={cn(buttonVariants({ size: "sm" }))}>
              Check for a job
            </Link>
          )}
          {cv.made && !cv.derived_from_id && (
            <Link
              to={`/me/cvs/new?from=${cv.id}`}
              aria-label={`Make a new version of ${cvName(cv)}`}
              className={buttonVariants({ size: "sm", variant: "secondary" })}
            >
              Make a new version
            </Link>
          )}
          {cv.parse_status === "failed" && (
            <Button size="sm" variant="secondary" onClick={onRetry}>
              <RotateCcw aria-hidden /> Try again
            </Button>
          )}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={`Download ${cvName(cv)}`}
            onClick={() => api.downloadCV(cv).catch((e) => toast({ tone: "error", message: errorText(e) }))}
          >
            <Download aria-hidden />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={`Rename ${cvName(cv)}`}
            onClick={() => {
              setName(cv.label ?? "");
              setEditing(true);
            }}
          >
            <Pencil aria-hidden />
          </Button>
          <Button size="icon-sm" variant="quiet-danger" aria-label={`Delete ${cvName(cv)}`} onClick={onDelete}>
            <Trash2 aria-hidden />
          </Button>
        </div>
      </Card>
    </li>
  );
}
