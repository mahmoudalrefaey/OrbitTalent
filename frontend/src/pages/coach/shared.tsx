import type { AssessmentStatus, CV, EditStatus } from "@/api/client";
import { Badge, type BadgeProps } from "@/components/ui/badge";

export const dateFmt = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function cvName(cv: Pick<CV, "label" | "filename">): string {
  return cv.label || cv.filename;
}

export function fileSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
}

type Variant = NonNullable<BadgeProps["variant"]>;

export function CVStatus({ cv }: { cv: CV }) {
  if (cv.parse_status === "parsed") return <Badge variant="sage">Ready</Badge>;
  if (cv.parse_status === "failed") return <Badge variant="danger">Couldn't read</Badge>;
  return <Badge variant="secondary">Reading…</Badge>;
}

const A_LABEL: Record<AssessmentStatus, [string, Variant]> = {
  pending: ["Queued", "secondary"],
  processing: ["Checking…", "info"],
  done: ["Done", "sage"],
  failed: ["Didn't finish", "danger"],
};

export function AssessmentStatusBadge({ status }: { status: AssessmentStatus }) {
  const [label, variant] = A_LABEL[status];
  return <Badge variant={variant}>{label}</Badge>;
}

export const EDIT_LABEL: Record<EditStatus, [string, Variant]> = {
  proposed: ["Suggested", "sunflower"],
  accepted: ["Accepted", "sage"],
  rejected: ["Rejected", "outline"],
  blocked: ["Can't apply", "danger"],
};

/** Highlight colours on the preview, one per decision. */
export const HIGHLIGHT_CLASS: Record<EditStatus, string> = {
  proposed: "bg-sunflower/25 ring-2 ring-sunflower",
  accepted: "bg-sage/25 ring-2 ring-sage",
  rejected: "bg-muted/30 ring-1 ring-muted-foreground/40",
  blocked: "bg-danger/10 ring-2 ring-danger/70",
};
