import type { InputHTMLAttributes, ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "id" | "value"> {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  hint?: ReactNode;
  /** Shown before the label. */
  icon?: ReactNode;
}

/** A labelled text field with its hint and error tied to it for screen readers. */
export function Field({ id, label, value, onChange, error, hint, icon, ...input }: Props) {
  const help = error || hint;
  return (
    <div className="space-y-1.5">
      {icon ? (
        <div className="flex items-center gap-2 text-foreground">
          {icon}
          <Label htmlFor={id}>{label}</Label>
        </div>
      ) : (
        <Label htmlFor={id}>{label}</Label>
      )}
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error}
        aria-describedby={help ? `${id}-help` : undefined}
        {...input}
      />
      {help && (
        <p
          id={`${id}-help`}
          role={error ? "alert" : undefined}
          className={error ? "text-xs text-danger" : "text-xs text-muted-foreground"}
        >
          {help}
        </p>
      )}
    </div>
  );
}
