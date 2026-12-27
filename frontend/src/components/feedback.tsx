import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Empty states (DESIGN_SYSTEM §11.3)                                  */
/* ------------------------------------------------------------------ */

/** Small ink-line illustration built from the logo: open orbit + coral core. */
export function OrbitIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 96" className={cn("h-20 w-auto", className)} aria-hidden fill="none">
      <path
        d="M30 62a32 32 0 0 1 44-40M86 30a32 32 0 0 1-30 46M48 76a32 32 0 0 1-20-24"
        className="stroke-foreground"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M14 54c10 22 52 30 80 10"
        className="stroke-lavender"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeDasharray="2 5"
      />
      <circle cx="60" cy="48" r="8" className="fill-primary" />
      <circle cx="94" cy="64" r="3.5" className="fill-sage" />
      <circle cx="22" cy="30" r="2.5" className="fill-sunflower" />
    </svg>
  );
}

export function EmptyState({
  title,
  children,
  action,
  illustration = true,
  className,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  illustration?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-card/60 px-6 py-12 text-center",
        className
      )}
    >
      {illustration && <OrbitIllustration />}
      <h2 className="text-title-md text-foreground">{title}</h2>
      {children && <p className="max-w-prose text-body text-muted-foreground">{children}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Inline alerts (DESIGN_SYSTEM §11.2)                                 */
/* ------------------------------------------------------------------ */

const ALERT = {
  info: { cls: "bg-info-tint text-info", Icon: Info },
  success: { cls: "bg-success-tint text-success", Icon: CheckCircle2 },
  warning: { cls: "bg-warning-tint text-warning", Icon: AlertTriangle },
  error: { cls: "bg-danger-tint text-danger", Icon: AlertCircle },
};

export function InlineAlert({
  tone = "info",
  title,
  children,
  action,
  className,
}: {
  tone?: keyof typeof ALERT;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const { cls, Icon } = ALERT[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-lg px-4 py-3", cls, className)}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-label font-semibold">{title}</p>
        {children && <div className="text-body text-foreground/90">{children}</div>}
        {action && <div className="pt-1">{action}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page header: one title-lg per page, description beneath             */
/* ------------------------------------------------------------------ */

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  level = 1,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  level?: 1 | 2;
}) {
  const H = level === 1 ? "h1" : "h2";
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1">
        {eyebrow && <div className="text-caption text-muted-foreground">{eyebrow}</div>}
        <H className={level === 1 ? "text-title-lg text-foreground" : "text-title-md text-foreground"}>
          {title}
        </H>
        {description && <p className="max-w-prose text-body text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
