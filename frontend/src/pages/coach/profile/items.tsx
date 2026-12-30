import { useId, useState, type FormEvent } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { CandidateProfile } from "@/api/client";
import { Field } from "@/components/field";
import { InlineAlert } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";
import { tidy } from "@/lib/details";
import { errorText } from "@/lib/utils";
import { SectionCard, type SaveSection } from "./section";

export type ListKey = "work" | "education" | "projects";
export type Item = CandidateProfile[ListKey][number];
/** Every field of a work, education or project entry is text. */
export type Values = Record<string, string>;

interface Kind {
  title: string;
  description: string;
  add: string;
  empty: string;
  /** The first two name the entry; one of them is needed. */
  fields: { key: string; label: string; placeholder?: string; half?: boolean; max?: number }[];
  names: string[];
  details: string;
  missing: string;
}

const DATES = [
  { key: "start", label: "From", placeholder: "Jan 2022", half: true, max: 40 },
  { key: "end", label: "To", placeholder: "Present", half: true, max: 40 },
];

export const KINDS: Record<ListKey, Kind> = {
  work: {
    title: "Work experience",
    description: "Include what your CV leaves out. Tailoring can use it when a job asks for it.",
    add: "Add a job",
    empty: "No jobs yet.",
    fields: [{ key: "title", label: "Job title" }, { key: "company", label: "Company" }, ...DATES],
    names: ["title", "company"],
    details: "What you did",
    missing: "Add a job title or a company.",
  },
  education: {
    title: "Education",
    description: "Degrees, courses and training.",
    add: "Add education",
    empty: "No education yet.",
    fields: [{ key: "degree", label: "Degree or course" }, { key: "school", label: "School" }, ...DATES],
    names: ["degree", "school"],
    details: "Details",
    missing: "Add a degree or a school.",
  },
  projects: {
    title: "Projects",
    description: "Things you built or led, at work or on your own.",
    add: "Add a project",
    empty: "No projects yet.",
    fields: [
      { key: "name", label: "Project name" },
      { key: "link", label: "Link", placeholder: "https://", max: 300 },
    ],
    names: ["name"],
    details: "What it is, and what you did",
    missing: "Give the project a name.",
  },
};

export const valuesOf = (item: Item) => item as unknown as Values;
export const nameOf = (list: ListKey, v: Values) =>
  KINDS[list].names
    .map((k) => v[k])
    .filter(Boolean)
    .join(", ");

export function ItemFields({ list, values, onChange }: { list: ListKey; values: Values; onChange: (v: Values) => void }) {
  const id = useId();
  const kind = KINDS[list];
  return (
    <div className="grid grid-cols-2 gap-4">
      {kind.fields.map((f) => (
        <div key={f.key} className={f.half ? "" : "col-span-2 sm:col-span-1"}>
          <Field
            id={`${id}-${f.key}`}
            label={f.label}
            placeholder={f.placeholder}
            maxLength={f.max ?? 200}
            value={values[f.key] ?? ""}
            onChange={(v) => onChange({ ...values, [f.key]: v })}
          />
        </div>
      ))}
      <div className="col-span-2 space-y-1.5">
        <Label htmlFor={`${id}-details`}>{kind.details}</Label>
        <Textarea
          id={`${id}-details`}
          rows={4}
          maxLength={3000}
          value={values.details ?? ""}
          onChange={(e) => onChange({ ...values, details: e.target.value })}
        />
      </div>
    </div>
  );
}

export function ItemSummary({ list, values }: { list: ListKey; values: Values }) {
  const [first, second] = KINDS[list].names.map((k) => values[k]).filter(Boolean);
  const dates = [values.start, values.end].filter(Boolean).join(" to ");
  return (
    <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
      <p className="text-label font-semibold text-foreground">{first}</p>
      {(second || dates || values.link) && (
        <p className="flex flex-wrap gap-x-2 text-caption text-muted-foreground">
          {second && <span>{second}</span>}
          {dates && <span>{dates}</span>}
          {values.link && <span>{values.link}</span>}
        </p>
      )}
      {values.details && <p className="line-clamp-3 whitespace-pre-line text-body text-copy">{values.details}</p>}
    </div>
  );
}

/** Work, education or projects: a list where each entry is added, changed or removed on its own. */
export function ItemsSection({ list, items, save }: { list: ListKey; items: Item[]; save: SaveSection }) {
  const kind = KINDS[list];
  /** An entry's id, "new", or null when nothing is open. */
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function store(next: Values[]) {
    setBusy(true);
    setError(null);
    try {
      await save({ [list]: next }, `${kind.title} is saved.`);
      setOpen(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const form = (item: Values | null) => (
    <ItemForm
      list={list}
      initial={item ?? {}}
      busy={busy}
      onCancel={() => {
        setOpen(null);
        setError(null);
      }}
      onSave={(v) => {
        const all = items.map(valuesOf);
        return store(item ? all.map((x) => (x.id === item.id ? v : x)) : [v, ...all]);
      }}
    />
  );

  return (
    <SectionCard title={kind.title} description={kind.description}>
      {error && (
        <InlineAlert tone="error" title="That wasn't saved">
          {error}
        </InlineAlert>
      )}
      {open === "new" && form(null)}
      {items.length === 0 && open !== "new" && <p className="text-body text-muted-foreground">{kind.empty}</p>}
      {items.length > 0 && (
        <ul className="divide-y divide-border" aria-label={kind.title}>
          {items.map(valuesOf).map((v) => (
            <li key={v.id} className="py-4 first:pt-0 last:pb-0">
              {open === v.id ? (
                form(v)
              ) : (
                <div className="flex items-start justify-between gap-3">
                  <ItemSummary list={list} values={v} />
                  <div className="flex shrink-0">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Edit ${nameOf(list, v)}`}
                      disabled={busy}
                      onClick={() => setOpen(v.id)}
                    >
                      <Pencil aria-hidden />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="quiet-danger"
                      aria-label={`Remove ${nameOf(list, v)}`}
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(`Remove ${nameOf(list, v)} from your profile?`))
                          void store(items.map(valuesOf).filter((x) => x.id !== v.id));
                      }}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {open === null && (
        <Button variant="secondary" onClick={() => setOpen("new")} disabled={busy}>
          <Plus aria-hidden /> {kind.add}
        </Button>
      )}
    </SectionCard>
  );
}

function ItemForm({
  list,
  initial,
  busy,
  onSave,
  onCancel,
}: {
  list: ListKey;
  initial: Values;
  busy: boolean;
  onSave: (v: Values) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState(initial);
  const [missing, setMissing] = useState(false);

  function submit(e: FormEvent) {
    e.preventDefault();
    const unnamed = KINDS[list].names.every((k) => !tidy(values[k] ?? ""));
    setMissing(unnamed);
    if (!unnamed) onSave(values);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <ItemFields list={list} values={values} onChange={setValues} />
      {missing && (
        <p role="alert" className="text-caption text-danger">
          {KINDS[list].missing}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" loading={busy}>
          Save
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
