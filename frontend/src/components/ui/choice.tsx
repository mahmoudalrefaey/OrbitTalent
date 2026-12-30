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
