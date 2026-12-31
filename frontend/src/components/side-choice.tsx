import { Briefcase, Search } from "lucide-react";
import type { AccountType } from "@/api/client";
import { cn } from "@/lib/utils";

const SIDES = [
  { value: "hr", label: "I'm hiring", hint: "Screen and rank CVs for your roles", icon: Briefcase },
  { value: "candidate", label: "I'm job hunting", hint: "Check and tailor your own CV", icon: Search },
] as const;

/** "I'm hiring" or "I'm job hunting", while joining. */
export function SideChoice({ value, onChange }: { value: AccountType; onChange: (side: AccountType) => void }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1.5 text-sm font-medium text-foreground">What brings you here?</legend>
      <div className="grid grid-cols-2 gap-2">
        {SIDES.map((s) => (
          <label
            key={s.value}
            className={cn(
              "flex cursor-pointer flex-col gap-1 rounded-lg border px-3 py-3 transition-colors focus-within:ring-2 focus-within:ring-ring",
              value === s.value
                ? "border-primary bg-primary-tint text-primary-tint-foreground"
                : "border-border hover:bg-secondary"
            )}
          >
            <input
              type="radio"
              name="account-type"
              value={s.value}
              checked={value === s.value}
              onChange={() => onChange(s.value)}
              className="sr-only"
            />
            <span className="flex items-center gap-2 text-sm font-semibold">
              <s.icon className="h-4 w-4" aria-hidden /> {s.label}
            </span>
            <span className="text-xs text-muted-foreground">{s.hint}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
