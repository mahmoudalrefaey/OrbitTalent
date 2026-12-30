import { useId } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type Options<T extends string> = readonly (readonly [T, string])[];

/** Buttons to pick from instead of typing. Pressing a chosen one again clears it. */
export function ChooseMany<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Options<T>;
  value: readonly T[];
  onChange: (value: T[]) => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="space-y-2">
      <p id={id} className="text-label text-foreground">
        {label}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map(([key, text]) => {
          const on = value.includes(key);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(options.map(([k]) => k).filter((k) => (k === key ? !on : value.includes(k))))}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3.5 text-label transition-colors duration-quick focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                on
                  ? "border-foreground bg-foreground text-background"
                  : "border-input bg-card text-foreground hover:border-foreground/60 hover:bg-secondary"
              )}
            >
              {on && <Check className="h-4 w-4" aria-hidden />}
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The same, with one answer at most. */
export function ChooseOne<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Options<T>;
  value: T | "";
  onChange: (value: T | "") => void;
}) {
  return (
    <ChooseMany
      label={label}
      options={options}
      value={value ? [value] : []}
      onChange={(next) => onChange(next.find((k) => k !== value) ?? "")}
    />
  );
}

/** One answer from a few, as large buttons. Real radio buttons underneath, so the arrow keys work.
 *  An optional answer is cleared by pressing it again. */
export function RadioCards<T extends string>({
  label,
  options,
  notes,
  hint,
  value,
  onChange,
  error,
  optional,
  wide,
}: {
  label: string;
  options: Options<T>;
  /** A short explanation under each answer. */
  notes?: Partial<Record<T, string>>;
  hint?: string;
  value: T | "";
  onChange: (value: T | "") => void;
  error?: string;
  optional?: boolean;
  /** One column on phones, for answers with explanations. */
  wide?: boolean;
}) {
  const id = useId();
  const help = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset aria-describedby={help} className="space-y-2">
      <legend className="mb-2 text-label text-foreground">
        {label}
        {optional && <span className="font-normal text-muted-foreground"> (optional)</span>}
      </legend>
      <div className={cn("grid gap-2", wide ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2")}>
        {options.map(([key, text]) => {
          const on = value === key;
          return (
            <label
              key={key}
              className={cn(
                "flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-4 py-2.5 transition-colors duration-quick focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background",
                on
                  ? "border-foreground bg-foreground text-background"
                  : "border-input bg-card text-foreground hover:border-foreground/60 hover:bg-secondary",
                error && "border-danger"
              )}
            >
              <input
                type="radio"
                name={id}
                checked={on}
                data-invalid={!!error}
                onChange={() => onChange(key)}
                onClick={() => on && optional && onChange("")}
                className="sr-only"
              />
              <span aria-hidden className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2", on ? "border-background" : "border-input")}>
                {on && <span className="h-2 w-2 rounded-full bg-background" />}
              </span>
              <span className="min-w-0">
                <span className="block text-label font-semibold">{text}</span>
                {notes?.[key] && <span className={cn("block text-caption", on ? "text-background/80" : "text-muted-foreground")}>{notes[key]}</span>}
              </span>
            </label>
          );
        })}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-caption text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
