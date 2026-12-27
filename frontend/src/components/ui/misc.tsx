import { forwardRef, type HTMLAttributes, type LabelHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const Label = forwardRef<HTMLLabelElement, LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    // Generic wrapper: callers pass htmlFor (or nest the control) through props.
    // eslint-disable-next-line jsx-a11y/label-has-associated-control
    <label ref={ref} className={cn("block text-label text-foreground", className)} {...props} />
  )
);
Label.displayName = "Label";

/**
 * Determinate progress bar (0–100). One calm colour: progress is never a
 * red/amber/green verdict on a person. `tone` is kept for API compatibility.
 */
export function Progress({
  value,
  className,
  label,
}: {
  value: number;
  className?: string;
  tone?: "auto" | "primary";
  /** Accessible name, e.g. "Upload progress". */
  label?: string;
}) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-secondary", className)}
    >
      <div
        className="h-full rounded-full bg-primary-strong transition-[width] duration-gentle ease-enter"
        style={{ width: `${v}%` }}
      />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden />;
}

export function Separator({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div role="separator" className={cn("h-px w-full bg-border", className)} {...props} />;
}
