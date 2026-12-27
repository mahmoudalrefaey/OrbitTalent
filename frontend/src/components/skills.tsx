import { useState } from "react";
import { ArrowRightLeft, Check, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Skill chips (DESIGN_SYSTEM §9.3). Missing skills are "skills to build":
 * dashed and neutral, never red, never an ✕.
 */
export type SkillKind = "matched" | "missing" | "transferable";

const STYLE: Record<SkillKind, string> = {
  matched: "border-transparent bg-sage-tint text-sage-foreground",
  missing: "border-dashed border-input bg-card text-copy",
  transferable: "border-transparent bg-accent text-accent-foreground",
};
const ICON = { matched: Check, missing: Plus, transferable: ArrowRightLeft };
const SR = { matched: "Has", missing: "To build:", transferable: "Related:" };

export function SkillChip({ skill, kind }: { skill: string; kind: SkillKind }) {
  const Icon = ICON[kind];
  return (
    <li
      className={cn(
        "inline-flex items-center gap-1 rounded-sm border px-2 py-1 text-caption font-medium",
        STYLE[kind]
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="sr-only">{SR[kind]} </span>
      {skill}
    </li>
  );
}

/** A titled group of chips that shows 8, then expands in place. */
export function SkillGroup({
  title,
  description,
  skills,
  kind,
  empty,
  limit = 8,
}: {
  title: string;
  description?: string;
  skills: string[];
  kind: SkillKind;
  empty?: string;
  limit?: number;
}) {
  const [open, setOpen] = useState(false);
  const shown = open ? skills : skills.slice(0, limit);
  const rest = skills.length - shown.length;
  return (
    <section className="space-y-2">
      <div>
        <h3 className="font-sans text-label font-semibold text-foreground">
          {title}{" "}
          {skills.length > 0 && (
            <span className="font-normal text-muted-foreground">· {skills.length}</span>
          )}
        </h3>
        {description && skills.length > 0 && (
          <p className="text-caption text-muted-foreground">{description}</p>
        )}
      </div>
      {skills.length === 0 ? (
        <p className="text-caption text-muted-foreground">{empty ?? "None found."}</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {shown.map((s) => (
            <SkillChip key={s} skill={s} kind={kind} />
          ))}
          {rest > 0 && (
            <li>
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="rounded-sm px-2 py-1 text-caption font-medium text-link hover:underline"
              >
                + {rest} more
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
