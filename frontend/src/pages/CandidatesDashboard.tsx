import { useMemo, useRef, useState, type DragEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileUp, Search as SearchIcon } from "lucide-react";
import {
  api,
  type Candidate,
  type CandidateStage,
  type RejectionReason,
} from "@/api/client";
import { STAGE_LABELS, StageSelect, StatusTag, TierBadge } from "@/components/common";
import { Avatar } from "@/components/avatar";
import { FitBadge, candidateFit, fitBand, notAssessedText } from "@/components/fit";
import { SkillChip } from "@/components/skills";
import { EmptyState, InlineAlert } from "@/components/feedback";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/misc";
import { BulkActionBar } from "@/components/bulk-action-bar";
import { downloadCsv, toCsv } from "@/lib/csv";
import { candidateLocation, candidateName, firstName } from "@/lib/people";
import { useScoringDetails } from "@/lib/prefs";
import { cn, errorText, formatUsd } from "@/lib/utils";
import { pollEvery, resetPolling } from "@/lib/poll";

/** Stage views replace the old Interviews and Rejected tabs. */
export const STAGE_VIEWS: { key: string; label: string; stages: CandidateStage[] | null }[] = [
  { key: "all", label: "Everyone", stages: null },
  { key: "new", label: "New", stages: ["new", "ai_screened", "qualified"] },
  { key: "shortlisted", label: "Shortlisted", stages: ["shortlisted", "assessment_pending", "assessment_passed"] },
  { key: "interviewing", label: "Interviewing", stages: ["interview_scheduled", "interview_passed", "final_review"] },
  { key: "offer", label: "Offer & hired", stages: ["offer_sent", "hired"] },
  { key: "closed", label: "Not moving forward", stages: ["rejected", "withdrawn"] },
];

type Sort = "fit" | "newest" | "name";

const friendly = errorText;

export default function CandidatesDashboard() {
  const { jobId } = useParams();
  const id = Number(jobId);
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const showDetails = useScoringDetails();
  const fileRef = useRef<HTMLInputElement>(null);
  const [params, setParams] = useSearchParams();
  const view = params.get("view") ?? "all";

  const [query, setQuery] = useState("");
  const [goodFitOnly, setGoodFitOnly] = useState(false);
  const [sort, setSort] = useState<Sort>("fit");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [uploadError, setUploadError] = useState("");
  const [dragging, setDragging] = useState(false);

  const { data: candidates = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["candidates", id],
    queryFn: () => api.listCandidates(id),
    enabled: !Number.isNaN(id),
    // Poll while any CV is still being read (slowing down, and capped).
    refetchInterval: (q) =>
      pollEvery(
        `candidates:${id}`,
        (q.state.data ?? []).some(
          (c) => c.score_status === "pending" || c.score_status === "processing"
        )
      ),
  });

  const upload = useMutation({
    mutationFn: (files: FileList) => api.uploadCandidates(id, files),
    onMutate: () => setUploadError(""),
    onSuccess: ({ created, rejected }) => {
      resetPolling(`candidates:${id}`);
      qc.invalidateQueries({ queryKey: ["candidates", id] });
      qc.invalidateQueries({ queryKey: ["job", id] });
      const n = created.length;
      if (n > 0)
        toast({
          tone: "success",
          message: `Got ${n === 1 ? "it" : `${n} CVs`}. We're reading ${n === 1 ? "the CV" : "them"} now; this usually takes under a minute.`,
        });
      if (rejected.length > 0)
        setUploadError(
          rejected.map((r) => `${r.filename}: ${r.reason}`).join(" ")
        );
    },
    onError: (e) => setUploadError(friendly(e)),
    onSettled: () => {
      if (fileRef.current) fileRef.current.value = "";
    },
  });

  const setStage = useMutation({
    mutationFn: ({ c, stage }: { c: Candidate; stage: CandidateStage; undo?: boolean }) =>
      api.updateStage(c.id, stage),
    onSuccess: (_res, { c, stage, undo }) => {
      qc.invalidateQueries({ queryKey: ["candidates", id] });
      if (undo) return;
      const prev = c.stage;
      toast({
        tone: "success",
        message: `Moved ${firstName(candidateName(c))} to ${STAGE_LABELS[stage]}.`,
        action: { label: "Undo", onClick: () => setStage.mutate({ c: { ...c, stage }, stage: prev, undo: true }) },
      });
    },
    onError: (e) => toast({ tone: "error", message: `That didn't save: ${friendly(e)}` }),
  });

  const bulk = useMutation({
    mutationFn: (body: Parameters<typeof api.bulkAction>[0]) => api.bulkAction(body),
    onSuccess: (res, body) => {
      if (res.action === "export" && res.candidates) {
        downloadCsv(`role-${id}-selected.csv`, toCsv(res.candidates as never[]));
        toast({ tone: "success", message: `Exported ${res.candidates.length} people to CSV.` });
      } else {
        const n = res.updated ?? body.candidate_ids.length;
        const where =
          body.action === "reject"
            ? "Not moving forward"
            : body.action === "shortlist"
            ? "Shortlisted"
            : body.stage
            ? STAGE_LABELS[body.stage]
            : "the new stage";
        toast({ tone: "success", message: `Moved ${n} ${n === 1 ? "person" : "people"} to ${where}.` });
      }
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["candidates", id] });
    },
    onError: (e) => toast({ tone: "error", message: `That didn't work: ${friendly(e)}` }),
  });

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const v of STAGE_VIEWS)
      m[v.key] = v.stages ? candidates.filter((c) => v.stages!.includes(c.stage)).length : candidates.length;
    return m;
  }, [candidates]);

  const shown = useMemo(() => {
    const stages = STAGE_VIEWS.find((v) => v.key === view)?.stages ?? null;
    const q = query.trim().toLowerCase();
    const rows = candidates.filter((c) => {
      if (stages && !stages.includes(c.stage)) return false;
      if (q) {
        const hay = [candidateName(c), c.filename, c.city, c.country, ...c.matched_keywords]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (goodFitOnly) {
        const f = candidateFit(c);
        if (f == null || !["strong", "good"].includes(fitBand(f))) return false;
      }
      return true;
    });
    rows.sort((a, b) => {
      if (sort === "name") return candidateName(a).localeCompare(candidateName(b));
      if (sort === "newest") return b.created_at.localeCompare(a.created_at);
      return (candidateFit(b) ?? -1) - (candidateFit(a) ?? -1);
    });
    return rows;
  }, [candidates, view, query, goodFitOnly, sort]);

  const inProgress = candidates.filter(
    (c) => c.score_status === "pending" || c.score_status === "processing"
  ).length;
  const failed = candidates.filter((c) => c.score_status === "failed");

  function toggle(cid: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(cid)) next.delete(cid);
      else next.add(cid);
      return next;
    });
  }
  const allShownSelected = shown.length > 0 && shown.every((c) => selected.has(c.id));
  function toggleAll() {
    setSelected(allShownSelected ? new Set() : new Set(shown.map((c) => c.id)));
  }

  const ids = [...selected];
  const runBulk = (
    action: "move_stage" | "reject" | "shortlist" | "export",
    extra?: { stage?: CandidateStage; rejection_reason?: RejectionReason }
  ) => bulk.mutate({ candidate_ids: ids, action, ...extra });

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) upload.mutate(e.dataTransfer.files);
  }

  const dropZone = (compact: boolean) => (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-card text-center transition-colors duration-quick",
        compact ? "px-4 py-5 sm:flex-row sm:gap-4 sm:text-left" : "px-6 py-12",
        dragging && "border-primary bg-primary-tint"
      )}
    >
      <FileUp className="h-6 w-6 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-label font-semibold text-foreground">
          {upload.isPending ? "Uploading…" : "Drag CVs here, or browse your files"}
        </p>
        <p className="text-caption text-muted-foreground">PDF or Word (.docx) · up to 5 MB each · 10 at a time</p>
      </div>
      <Button
        variant={compact ? "secondary" : "default"}
        loading={upload.isPending}
        onClick={() => fileRef.current?.click()}
      >
        {!upload.isPending && <FileUp aria-hidden />}
        {upload.isPending ? "Uploading…" : "Add CVs"}
      </Button>
      <input
        ref={fileRef}
        type="file"
        multiple
        accept=".pdf,.docx"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => e.target.files?.length && upload.mutate(e.target.files)}
      />
    </div>
  );

  if (isError) {
    return (
      <InlineAlert
        tone="error"
        title="This list didn't load"
        action={<Button variant="secondary" size="sm" onClick={() => refetch()}>Try again</Button>}
      >
        Check your connection and try again.
      </InlineAlert>
    );
  }

  return (
    <div className="space-y-5">
      {/* Polite progress announcements while CVs are being read. */}
      <p className="sr-only" aria-live="polite">
        {inProgress > 0 ? `Reading ${inProgress} CVs` : candidates.length ? `${shown.length} people shown` : ""}
      </p>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-lg" />
          ))}
        </div>
      ) : candidates.length === 0 ? (
        <div className="space-y-4">
          <EmptyState title="Let's meet some candidates" illustration>
            Add the CVs you've received for this role. We'll read each one, find their skills and show you who fits best, and why.
          </EmptyState>
          {dropZone(false)}
          {uploadError && <UploadError message={uploadError} />}
        </div>
      ) : (
        <>
          {dropZone(true)}
          {uploadError && <UploadError message={uploadError} />}

          {inProgress > 0 && (
            <InlineAlert tone="info" title={`Reading ${inProgress} ${inProgress === 1 ? "CV" : "CVs"}…`}>
              Finding skills and comparing them with the role. People appear below as soon as they're ready.
            </InlineAlert>
          )}
          {failed.length > 0 && (
            <InlineAlert tone="warning" title={`${failed.length} ${failed.length === 1 ? "CV" : "CVs"} couldn't be read`}>
              They may be scanned images. Try a text-based PDF or a Word file instead.
            </InlineAlert>
          )}

          {/* Stage views */}
          <div role="tablist" aria-label="Stage" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
            {STAGE_VIEWS.map((v) => {
              const active = v.key === view;
              return (
                <button
                  key={v.key}
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelected(new Set());
                    setParams(v.key === "all" ? {} : { view: v.key }, { replace: true });
                  }}
                  className={cn(
                    "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-label transition-colors duration-quick",
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-card text-muted-foreground hover:border-input hover:text-foreground"
                  )}
                >
                  {v.label}
                  <span className={cn("tabular text-caption", active ? "text-background/80" : "text-subtle")}>
                    {counts[v.key]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search, filter, sort */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name, skill or location"
                aria-label="Search people in this role"
                className="pl-9"
              />
            </div>
            <button
              type="button"
              aria-pressed={goodFitOnly}
              onClick={() => setGoodFitOnly((v) => !v)}
              className={cn(
                "flex h-11 shrink-0 items-center rounded-full border px-4 text-label transition-colors duration-quick",
                goodFitOnly
                  ? "border-foreground bg-foreground text-background"
                  : "border-input bg-card text-foreground hover:bg-secondary"
              )}
            >
              Strong or good fit
            </button>
            <label className="flex items-center gap-2 text-caption text-muted-foreground">
              <span className="shrink-0">Sort by</span>
              <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-11">
                <option value="fit">Best fit</option>
                <option value="newest">Newest</option>
                <option value="name">Name</option>
              </Select>
            </label>
          </div>

          {shown.length === 0 ? (
            <EmptyState
              illustration={false}
              title={query || goodFitOnly ? "No one matches these filters" : `No one in ${STAGE_VIEWS.find((v) => v.key === view)?.label ?? "this view"} yet`}
              action={
                (query || goodFitOnly) && (
                  <Button variant="secondary" onClick={() => { setQuery(""); setGoodFitOnly(false); }}>
                    Clear filters
                  </Button>
                )
              }
            >
              {query || goodFitOnly
                ? "Try removing a filter or searching for something broader."
                : "As you move people through the process, they'll appear here."}
            </EmptyState>
          ) : (
            <div className="space-y-2">
              <label className="flex h-9 w-fit items-center gap-2 px-1 text-caption text-muted-foreground">
                <input
                  type="checkbox"
                  checked={allShownSelected}
                  onChange={toggleAll}
                  className="h-4 w-4 rounded-sm accent-[hsl(var(--primary-strong))]"
                />
                Select all {shown.length}
              </label>

              <ul className="space-y-2">
                {shown.map((c) => (
                  <PersonCard
                    key={c.id}
                    c={c}
                    jobId={id}
                    selected={selected.has(c.id)}
                    onToggle={() => toggle(c.id)}
                    onStage={(stage) => setStage.mutate({ c, stage })}
                    showDetails={showDetails}
                  />
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <BulkActionBar
        count={selected.size}
        busy={bulk.isPending}
        onClear={() => setSelected(new Set())}
        onMoveStage={(stage) => runBulk("move_stage", { stage })}
        onReject={(rejection_reason) => runBulk("reject", { rejection_reason })}
        onShortlist={() => runBulk("shortlist")}
        onExport={() => runBulk("export")}
        onCompare={() => nav(`/app/compare?ids=${ids.slice(0, 4).join(",")}`)}
      />
    </div>
  );
}

function UploadError({ message }: { message: string }) {
  return (
    <InlineAlert tone="error" title="Those CVs didn't upload">
      {message}. Nothing was lost, so you can try again.
    </InlineAlert>
  );
}

function PersonCard({
  c,
  jobId,
  selected,
  onToggle,
  onStage,
  showDetails,
}: {
  c: Candidate;
  jobId: number;
  selected: boolean;
  onToggle: () => void;
  onStage: (s: CandidateStage) => void;
  showDetails: boolean;
}) {
  const name = candidateName(c);
  const place = candidateLocation(c);
  const fit = candidateFit(c);
  const ready = c.score_status === "scored";
  const closed = c.stage === "rejected" || c.stage === "withdrawn";

  return (
    <li
      className={cn(
        "relative flex flex-col gap-3 rounded-lg border bg-card p-4 transition-[border-color,box-shadow] duration-quick hover:shadow-raised focus-within:shadow-raised md:flex-row md:items-center md:gap-4",
        selected ? "border-primary" : "border-border"
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <label className="relative z-10 -m-2.5 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggle}
            className="h-4 w-4 rounded-sm accent-[hsl(var(--primary-strong))]"
            aria-label={`Select ${name}`}
          />
        </label>
        <Avatar name={name} size={40} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div>
            <Link
              to={`/app/jobs/${jobId}/candidates/${c.id}`}
              className="text-title-sm text-foreground after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:outline-none"
            >
              {name}
            </Link>
            <p className="truncate text-caption text-muted-foreground">
              {[place, c.experience_years != null ? `${c.experience_years} yrs experience` : null]
                .filter(Boolean)
                .join(" · ") || c.filename}
            </p>
          </div>
          {ready && c.matched_keywords.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Top matching skills">
              {c.matched_keywords.slice(0, 3).map((k) => (
                <SkillChip key={k} skill={k} kind="matched" />
              ))}
              {c.matched_keywords.length > 3 && (
                <li className="self-center text-caption text-muted-foreground">
                  +{c.matched_keywords.length - 3}
                </li>
              )}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusTag status={c.score_status} />
            {showDetails && (
              <>
                <TierBadge tier={c.tier_reached} />
                {c.est_cost_usd > 0 && (
                  <span className="text-caption text-muted-foreground">{formatUsd(c.est_cost_usd)}</span>
                )}
                {c.cache_hit && <span className="text-caption text-muted-foreground">cached</span>}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="relative z-10 flex items-center justify-between gap-4 border-t border-border pt-3 md:border-0 md:pt-0">
        <FitBadge value={ready ? fit : null} emptyText={notAssessedText(c.score_status)} className="md:w-36" />
        <StageSelect
          value={c.stage}
          onChange={onStage}
          label={`Stage for ${name}`}
          className={cn("w-52", closed && "text-muted-foreground")}
        />
      </div>
    </li>
  );
}
