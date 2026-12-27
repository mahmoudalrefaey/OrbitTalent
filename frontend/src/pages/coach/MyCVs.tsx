import { useRef, useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Pencil, RotateCcw, Trash2, Upload } from "lucide-react";
import { api, type CV } from "@/api/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label, Skeleton } from "@/components/ui/misc";
import { EmptyState, InlineAlert, PageHeader } from "@/components/feedback";
import { useToast } from "@/components/toast";
import { pollEvery } from "@/lib/poll";
import { cn, errorText } from "@/lib/utils";
import { CVStatus, cvName, dateFmt, fileSize } from "./shared";

export default function MyCVs() {
  const qc = useQueryClient();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [label, setLabel] = useState("");
  const [uploadError, setUploadError] = useState("");

  const { data: cvs = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["cvs"],
    queryFn: api.listCVs,
    refetchInterval: (q) =>
      pollEvery("cvs", (q.state.data ?? []).some((c) => c.parse_status === "pending")),
  });
  const { data: usage } = useQuery({ queryKey: ["coach-usage"], queryFn: api.coachUsage });

  const upload = useMutation({
    mutationFn: (file: File) => api.uploadCV(file, label.trim() || undefined),
    onMutate: () => setUploadError(""),
    onSuccess: (cv) => {
      setLabel("");
      qc.invalidateQueries({ queryKey: ["cvs"] });
      toast({ tone: "success", message: `Got ${cvName(cv)}. We're reading it now.` });
    },
    onError: (e) => setUploadError(errorText(e)),
    onSettled: () => {
      if (fileRef.current) fileRef.current.value = "";
    },
  });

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
        description="Upload your CV once, then check it against any job you're interested in. Only you can see your CVs."
        actions={
          <Link to="/me/assess" className={buttonVariants()}>
            Check my CV for a job
          </Link>
        }
      />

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
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              id="cv-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) upload.mutate(f);
              }}
            />
            <Button onClick={() => fileRef.current?.click()} loading={upload.isPending}>
              <Upload aria-hidden /> Upload a CV
            </Button>
          </div>
        </div>
        <p className="text-caption text-muted-foreground">
          PDF or Word (.docx), up to 5 MB. Your layout stays exactly as it is when we suggest changes.
        </p>
        {uploadError && (
          <InlineAlert tone="error" title="That file didn't upload">
            {uploadError}
          </InlineAlert>
        )}
      </Card>

      {usage && (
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
      ) : cvs.length === 0 ? (
        <EmptyState title="No CVs yet">
          Upload your CV to see how well it fits the jobs you want, and how to make it fit better.
        </EmptyState>
      ) : (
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
