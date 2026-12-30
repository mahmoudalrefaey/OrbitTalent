import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Download, Pencil, RotateCcw, X } from "lucide-react";
import { api, type Preview, type Tailored, type TailorEdit } from "@/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { EmptyState, InlineAlert, PageHeader } from "@/components/feedback";
import { useToast } from "@/components/toast";
import { pollEvery } from "@/lib/poll";
import { cn, errorText } from "@/lib/utils";
import { EDIT_LABEL, HIGHLIGHT_CLASS } from "./shared";

type Version = "original" | "tailored";

export default function TailorEditor() {
  const { tailoredId } = useParams();
  const id = Number(tailoredId);
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [version, setVersion] = useState<Version>("original");
  const [active, setActive] = useState<string | null>(null);

  const { data: t, isLoading, isError } = useQuery({
    queryKey: ["tailored", id],
    queryFn: () => api.getTailored(id),
    enabled: !Number.isNaN(id),
    refetchInterval: (q) =>
      pollEvery(`tailored:${id}`, ["pending", "processing"].includes(q.state.data?.status ?? "")),
  });

  const decide = useMutation({
    mutationFn: (v: { edit: TailorEdit; action: "accept" | "reject" | "edit" | "reset"; text?: string }) =>
      api.decideEdit(id, v.edit.id, { action: v.action, text: v.text }),
    onSuccess: (next) => qc.setQueryData(["tailored", id], next),
    onError: (e) => toast({ tone: "error", message: errorText(e) }),
  });

  const reassess = useMutation({
    mutationFn: () => api.reassess(id),
    onSuccess: (a) => {
      qc.invalidateQueries({ queryKey: ["cvs"] });
      qc.invalidateQueries({ queryKey: ["assessments"] });
      qc.invalidateQueries({ queryKey: ["coach-usage"] });
      nav(`/me/assessments/${a.id}`);
    },
    onError: (e) => toast({ tone: "error", message: errorText(e) }),
  });

  const [exporting, setExporting] = useState<"pdf" | "docx" | null>(null);
  async function exportAs(format: "pdf" | "docx") {
    setExporting(format);
    try {
      await api.exportTailored(id, format);
    } catch (e) {
      toast({ tone: "error", message: errorText(e) });
    } finally {
      setExporting(null);
    }
  }

  if (isError)
    return (
      <InlineAlert tone="error" title="This tailored CV didn't load">
        It may have been deleted, or your connection dropped.
      </InlineAlert>
    );
  if (isLoading || !t) return <Skeleton className="h-96" />;

  const header = (
    <PageHeader
      eyebrow={
        <Link to={`/me/assessments/${t.assessment_id}`} className="text-link hover:underline">
          Back to the assessment
        </Link>
      }
      title="Tailor your CV"
      description="We suggest new wording for lines already in your CV, using only what your CV and your profile say. Your layout, fonts and design stay exactly as they are. Nothing changes until you accept it."
    />
  );

  if (t.status === "pending" || t.status === "processing")
    return (
      <div className="space-y-8">
        {header}
        <InlineAlert tone="info" title="Writing suggestions…">
          Reading your CV line by line and matching it to the job. This usually takes under a minute.
        </InlineAlert>
      </div>
    );
  if (t.status === "failed")
    return (
      <div className="space-y-8">
        {header}
        <InlineAlert tone="error" title="We couldn't write suggestions this time">
          {t.error || "Something went wrong on our side."} You can start again from the assessment page; it won't use another
          tailoring.
        </InlineAlert>
      </div>
    );

  const accepted = t.edits.filter((e) => e.status === "accepted").length;

  return (
    <div className="space-y-6">
      {header}
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => exportAs("pdf")} loading={exporting === "pdf"} disabled={accepted === 0}>
          <Download aria-hidden /> Download PDF
        </Button>
        {t.kind === "docx" && (
          <Button variant="secondary" onClick={() => exportAs("docx")} loading={exporting === "docx"} disabled={accepted === 0}>
            <Download aria-hidden /> Download Word
          </Button>
        )}
        <Button variant="secondary" onClick={() => reassess.mutate()} loading={reassess.isPending} disabled={accepted === 0}>
          Re-check my fit <ArrowRight aria-hidden />
        </Button>
        <span className="text-caption text-muted-foreground">
          {accepted} of {t.edits.length} change{t.edits.length === 1 ? "" : "s"} accepted. Downloads include accepted changes only,
          with no highlights.
        </span>
      </div>

      {t.edits.length === 0 ? (
        <EmptyState title="No changes to suggest">
          Your CV already says what this job asks for, or its lines can't be changed without altering the layout.
        </EmptyState>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
          <PreviewPane t={t} version={version} setVersion={setVersion} active={active} setActive={setActive} />
          <ol className="space-y-3" aria-label="Suggested changes">
            {t.edits.map((e, i) => (
              <EditCard
                key={e.id}
                n={i + 1}
                edit={e}
                active={active === e.id}
                onFocus={() => setActive(e.id)}
                busy={decide.isPending && decide.variables?.edit.id === e.id}
                onDecide={(action, text) => decide.mutate({ edit: e, action, text })}
              />
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------- preview

function PreviewPane({
  t,
  version,
  setVersion,
  active,
  setActive,
}: {
  t: Tailored;
  version: Version;
  setVersion: (v: Version) => void;
  active: string | null;
  setActive: (id: string) => void;
}) {
  // The tailored preview depends on which changes are accepted (and their text).
  const sig = useMemo(
    () =>
      t.edits
        .filter((e) => e.status === "accepted")
        .map((e) => `${e.id}:${e.text}`)
        .join("|"),
    [t.edits]
  );
  const key = version === "original" ? "original" : `tailored:${sig}`;
  const { data: preview, isLoading, isError, error } = useQuery({
    queryKey: ["preview", t.id, key],
    queryFn: () => api.preview(t.id, version),
    staleTime: Infinity,
  });
  // Show every change on the original; only accepted ones on the tailored version.
  const statusById = new Map(t.edits.map((e) => [e.id, e.status]));

  return (
    <section aria-label="Preview" className="space-y-3">
      <div role="radiogroup" aria-label="Preview version" className="inline-flex rounded-md border border-border p-1">
        {(["original", "tailored"] as const).map((v) => (
          <button
            key={v}
            role="radio"
            aria-checked={version === v}
            onClick={() => setVersion(v)}
            className={cn(
              "h-8 rounded px-3 text-label",
              version === v ? "bg-primary-tint font-semibold text-primary-tint-foreground" : "text-muted-foreground hover:bg-secondary"
            )}
          >
            {v === "original" ? "Your CV now" : "With accepted changes"}
          </button>
        ))}
      </div>
      {isError ? (
        <InlineAlert tone="warning" title="The preview isn't available">
          {errorText(error)} You can still review the changes in the list and download the result.
        </InlineAlert>
      ) : isLoading || !preview ? (
        <Skeleton className="aspect-[1/1.414] w-full" />
      ) : (
        preview.pages.map((p) => (
          <PageView
            key={`${key}:${p.n}`}
            tailoredId={t.id}
            version={version}
            cacheKey={key}
            page={p}
            highlights={preview.highlights
              .filter((h) => h.page === p.n)
              .map((h) => ({ ...h, status: statusById.get(h.edit_id) ?? h.status }))}
            active={active}
            onSelect={setActive}
          />
        ))
      )}
      <p className="text-caption text-muted-foreground">
        Highlights: <span className="rounded px-1 ring-2 ring-sunflower">suggested</span>{" "}
        <span className="rounded px-1 ring-2 ring-sage">accepted</span>{" "}
        <span className="rounded px-1 ring-2 ring-danger/70">can't apply</span>. They appear here only.
      </p>
    </section>
  );
}

function PageView({
  tailoredId,
  version,
  cacheKey,
  page,
  highlights,
  active,
  onSelect,
}: {
  tailoredId: number;
  version: Version;
  cacheKey: string;
  page: Preview["pages"][number];
  highlights: Preview["highlights"];
  active: string | null;
  onSelect: (id: string) => void;
}) {
  // Results are tagged with the request they belong to, so a new page/version shows the
  // skeleton straight away without resetting state inside the effect.
  const key = `${tailoredId}:${page.n}:${version}:${cacheKey}`;
  const [result, setResult] = useState<{ key: string; src: string | null; failed: boolean } | null>(null);
  const src = result?.key === key ? result.src : null;
  const failed = result?.key === key && result.failed;
  useEffect(() => {
    let url: string | null = null;
    let live = true;
    api
      .previewPage(tailoredId, page.n, version)
      .then((u) => {
        url = u;
        if (live) setResult({ key, src: u, failed: false });
        else URL.revokeObjectURL(u);
      })
      .catch(() => live && setResult({ key, src: null, failed: true }));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [tailoredId, page.n, version, key]);

  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <div
      className="relative w-full overflow-hidden rounded-md border border-border bg-white shadow-sm"
      style={{ aspectRatio: `${page.width} / ${page.height}` }}
    >
      {src ? (
        <img src={src} alt={`Page ${page.n + 1} of your CV`} className="absolute inset-0 h-full w-full" />
      ) : failed ? (
        <p className="p-6 text-caption text-muted-foreground">This page couldn't be shown.</p>
      ) : (
        <Skeleton className="absolute inset-0" />
      )}
      {highlights.map((h) =>
        h.rects.map((r, i) => (
          <button
            key={`${h.edit_id}:${i}`}
            type="button"
            aria-label={`Change ${h.edit_id.replace("e", "")}`}
            onClick={() => {
              onSelect(h.edit_id);
              document.getElementById(`edit-${h.edit_id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }}
            className={cn(
              "absolute rounded-[2px] transition-shadow",
              HIGHLIGHT_CLASS[h.status],
              active === h.edit_id && "outline outline-2 outline-offset-2 outline-primary"
            )}
            style={{
              left: pct(r[0] - 1, page.width),
              top: pct(r[1] - 1, page.height),
              width: pct(r[2] - r[0] + 2, page.width),
              height: pct(r[3] - r[1] + 2, page.height),
            }}
          />
        ))
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------- changes

function EditCard({
  n,
  edit: e,
  active,
  busy,
  onFocus,
  onDecide,
}: {
  n: number;
  edit: TailorEdit;
  active: boolean;
  busy: boolean;
  onFocus: () => void;
  onDecide: (action: "accept" | "reject" | "edit" | "reset", text?: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(e.text); // only used while editing; seeded when editing starts
  const ref = useRef<HTMLLIElement>(null);
  const [label, variant] = EDIT_LABEL[e.status];
  const changed = e.text !== e.original;

  return (
    // Clicking anywhere on the card selects it (mouse shortcut). Keyboard users get the
    // same thing through onFocusCapture when they tab to any button inside.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <li id={`edit-${e.id}`} ref={ref} onFocusCapture={onFocus} onClick={onFocus}>
      <Card className={cn("space-y-3 p-4", active && "ring-2 ring-primary")}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-caption font-semibold text-muted-foreground">Change {n}</span>
          <Badge variant={variant}>{e.custom && e.status === "accepted" ? "Your wording" : label}</Badge>
        </div>
        <div className="space-y-2 text-body">
          <p className="text-muted-foreground line-through decoration-muted-foreground/50">{e.original}</p>
          {editing ? (
            <form
              className="space-y-2"
              onSubmit={(ev) => {
                ev.preventDefault();
                onDecide("edit", text);
                setEditing(false);
              }}
            >
              <Textarea
                aria-label={`Your wording for change ${n}`}
                rows={3}
                value={text}
                onChange={(ev) => setText(ev.target.value)}
                // Focus moves into the editor the person just opened.
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
              />
              <div className="flex gap-2">
                <Button size="sm" type="submit" loading={busy} disabled={!text.trim()}>
                  Use my wording
                </Button>
                <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            changed && <p className="font-medium text-foreground">{e.text}</p>
          )}
        </div>
        <p className="text-caption text-muted-foreground">
          <span className="font-semibold text-foreground">Why: </span>
          {e.reason}
          {e.requirement && <> (for “{e.requirement}”)</>}
        </p>
        {e.from_profile.length > 0 && (
          <p className="text-caption text-muted-foreground">
            <span className="font-semibold text-foreground">From your profile: </span>
            {e.from_profile.join("; ")}
          </p>
        )}
        {e.problems.length > 0 && (
          <ul className={cn("space-y-1 text-caption", e.status === "blocked" ? "text-danger" : "text-warning")}>
            {e.problems.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        )}
        {!editing && (
          <div className="flex flex-wrap gap-1">
            {e.status !== "accepted" && e.status !== "blocked" && (
              <Button size="sm" onClick={() => onDecide("accept")} loading={busy}>
                <Check aria-hidden /> Accept
              </Button>
            )}
            {e.status !== "rejected" && (
              <Button size="sm" variant="secondary" onClick={() => onDecide("reject")} disabled={busy}>
                <X aria-hidden /> Reject
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => {
                setText(e.text);
                setEditing(true);
              }} disabled={busy}>
              <Pencil aria-hidden /> Edit
            </Button>
            {e.custom && (
              <Button size="sm" variant="ghost" onClick={() => onDecide("reset")} disabled={busy}>
                <RotateCcw aria-hidden /> Use suggestion
              </Button>
            )}
          </div>
        )}
      </Card>
    </li>
  );
}
