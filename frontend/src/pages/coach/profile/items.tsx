import { useId, useState, type ReactNode } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Field } from "@/components/field";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { ChooseOne } from "@/components/ui/choice";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";
import { Select } from "@/components/ui/select";
import { tidy } from "@/lib/details";
import { errorText } from "@/lib/utils";
import { endsBeforeStart, inWords, lengthOf, needsYear, spanInWords } from "./dates";
import { AWARDS, DEGREES, JOB_TYPES, entriesOf, textOf, withEntries, type Entry, type ListKey } from "./model";
import { MonthPick, yearsFrom } from "./month-pick";
import type { ProfileStore } from "./use-profile";

/** One entry of any list while it's shown or edited. */
export type Values = Record<string, string | boolean>;
export const valuesOf = (entry: object) => entry as Values;
const say = (v: Values, key: string) => String(v[key] ?? "");
const spanOf = (v: Values) => ({ start: say(v, "start"), end: say(v, "end"), now: v.now === true });

interface FormProps {
  v: Values;
  set: (change: Values) => void;
  errors: Record<string, string>;
}
interface Kind {
  one: string;
  add: string;
  title: string;
  empty: string;
  /** The first two name the entry; one of `needs` must be filled in. */
  names: [string, string];
  needs: string[];
  missing: string;
  line: (v: Values) => string;
  blank: Values;
  Form: (p: FormProps) => ReactNode;
}

function Text({ v, set, errors, k, ...rest }: FormProps & { k: string; label: string; placeholder?: string; maxLength?: number }) {
  const id = useId();
  return <Field id={id} maxLength={200} value={say(v, k)} onChange={(x) => set({ [k]: x })} error={errors[k]} {...rest} />;
}
function Details({ v, set, label, hint }: FormProps & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} rows={5} maxLength={3000} value={say(v, "details")} onChange={(e) => set({ details: e.target.value })} aria-describedby={hint ? `${id}-help` : undefined} />
      {hint && (
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
function Year({ v, set }: FormProps) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Year</Label>
      <Select id={id} className="w-full" value={say(v, "year")} onChange={(e) => set({ year: e.target.value })}>
        <option value="">Choose</option>
        {yearsFrom(new Date().getFullYear(), 65, say(v, "year")).map((y) => (
          <option key={y}>{y}</option>
        ))}
      </Select>
    </div>
  );
}
/** Said where people write in their own words. */
export const LATER = "AI can improve the wording when you make a CV.";
const Two = ({ children }: { children: ReactNode }) => <div className="grid gap-4 sm:grid-cols-2">{children}</div>;

export const KINDS: Record<ListKey, Kind> = {
  work: {
    one: "job",
    add: "Add a job",
    title: "Jobs, newest first",
    empty: "No jobs yet.",
    names: ["title", "company"],
    needs: ["title", "company"],
    missing: "Add a job title or a company.",
    line: (v) => [spanInWords(spanOf(v)), lengthOf(spanOf(v))].filter(Boolean).join(", "),
    blank: { type: "", title: "", company: "", place: "", start: "", end: "", now: false, details: "" },
    Form: (p) => (
      <>
        <Two>
          <Text {...p} k="title" label="Job title" />
          <Text {...p} k="company" label="Company" />
        </Two>
        <ChooseOne label="Type" options={JOB_TYPES} value={say(p.v, "type") as (typeof JOB_TYPES)[number][0]} onChange={(type) => p.set({ type })} />
        <Text {...p} k="place" label="Place" placeholder="Cairo, Egypt, or Remote" />
        <Two>
          <MonthPick label="From" value={say(p.v, "start")} onChange={(start) => p.set({ start })} error={p.errors.start} />
          {p.v.now ? (
            <div>
              <p className="mb-1.5 text-label text-foreground">To</p>
              <p className="flex h-11 items-center text-body text-muted-foreground">Now</p>
            </div>
          ) : (
            <MonthPick label="To" value={say(p.v, "end")} onChange={(end) => p.set({ end })} error={p.errors.end} />
          )}
        </Two>
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-body text-foreground">
          <input
            type="checkbox"
            checked={p.v.now === true}
            onChange={(e) => p.set({ now: e.target.checked, end: "" })}
            className="h-5 w-5 accent-[hsl(var(--primary-strong))] dark:[color-scheme:dark]"
          />
          I work here now
        </label>
        <Details {...p} label="What did you do there?" hint={`Write it any way you like, one thing per line. ${LATER}`} />
      </>
    ),
  },
  degrees: {
    one: "degree",
    add: "Add a degree",
    title: "Degrees",
    empty: "No degrees yet.",
    names: ["degree", "school"],
    needs: ["degree", "school"],
    missing: "Add a field or a school.",
    line: (v) => [textOf(DEGREES, say(v, "level")), spanInWords(spanOf(v)), say(v, "grade")].filter(Boolean).join(", "),
    blank: { kind: "degree", level: "", degree: "", school: "", start: "", end: "", grade: "", details: "" },
    Form: (p) => (
      <>
        <ChooseOne label="Level" options={DEGREES} value={say(p.v, "level") as (typeof DEGREES)[number][0]} onChange={(level) => p.set({ level })} />
        <Two>
          <Text {...p} k="degree" label="Field" placeholder="Computer Science" />
          <Text {...p} k="school" label="University or school" />
        </Two>
        <Two>
          <MonthPick label="From" value={say(p.v, "start")} onChange={(start) => p.set({ start })} error={p.errors.start} />
          <MonthPick label="To" ahead={8} value={say(p.v, "end")} onChange={(end) => p.set({ end })} error={p.errors.end} />
        </Two>
        <Text {...p} k="grade" label="Grade" />
        <Details {...p} label="Anything to add?" hint="Such as your graduation project or an activity you took part in." />
      </>
    ),
  },
  courses: {
    one: "course",
    add: "Add a course",
    title: "Courses and training",
    empty: "No courses or training yet.",
    names: ["degree", "school"],
    needs: ["degree"],
    missing: "Give the course a name.",
    line: (v) => inWords(say(v, "end")),
    blank: { kind: "course", level: "", degree: "", school: "", start: "", end: "", grade: "", details: "" },
    Form: (p) => (
      <>
        <Text {...p} k="degree" label="Course or training" />
        <Text {...p} k="school" label="Where" />
        <MonthPick label="Finished" ahead={3} value={say(p.v, "end")} onChange={(end) => p.set({ end })} error={p.errors.end} />
      </>
    ),
  },
  certificates: {
    one: "certificate",
    add: "Add a certificate",
    title: "Certificates",
    empty: "No certificates yet.",
    names: ["name", "issuer"],
    needs: ["name"],
    missing: "Give the certificate a name.",
    line: (v) => say(v, "year"),
    blank: { name: "", issuer: "", year: "" },
    Form: (p) => (
      <>
        <Text {...p} k="name" label="Certificate" />
        <Two>
          <Text {...p} k="issuer" label="Given by" />
          <Year {...p} />
        </Two>
      </>
    ),
  },
  projects: {
    one: "project",
    add: "Add a project",
    title: "Projects",
    empty: "No projects yet.",
    names: ["name", "link"],
    needs: ["name"],
    missing: "Give the project a name.",
    line: () => "",
    blank: { name: "", link: "", details: "" },
    Form: (p) => (
      <>
        <Text {...p} k="name" label="Project name" />
        <Text {...p} k="link" label="Link" placeholder="https://" maxLength={300} />
        <Details {...p} label="What is it, and what did you do?" hint={`Write it any way you like. ${LATER}`} />
      </>
    ),
  },
  achievements: {
    one: "achievement",
    add: "Add an achievement",
    title: "Awards, publications and volunteering",
    empty: "No achievements yet.",
    names: ["title", "org"],
    needs: ["title"],
    missing: "Give the achievement a title.",
    line: (v) => [textOf(AWARDS, say(v, "kind")), say(v, "year")].filter(Boolean).join(", "),
    blank: { kind: "award", title: "", org: "", year: "" },
    Form: (p) => (
      <>
        <ChooseOne label="Kind" options={AWARDS} value={say(p.v, "kind") as (typeof AWARDS)[number][0]} onChange={(kind) => p.set({ kind: kind || "other" })} />
        <Text {...p} k="title" label="Title" />
        <Two>
          <Text {...p} k="org" label="Where" />
          <Year {...p} />
        </Two>
      </>
    ),
  },
};

export const nameOf = (list: ListKey, v: Values) =>
  KINDS[list].names
    .filter((k) => k !== "link")
    .map((k) => say(v, k))
    .filter(Boolean)
    .join(", ");

export function ItemSummary({ list, values }: { list: ListKey; values: Values }) {
  const kind = KINDS[list];
  const [first, second] = kind.names.map((k) => say(values, k)).filter(Boolean);
  const meta = [second, kind.line(values)].filter(Boolean).join(" · ");
  return (
    <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
      <p className="text-label font-semibold text-foreground">{first}</p>
      {meta && <p className="text-caption text-muted-foreground">{meta}</p>}
    </div>
  );
}

export function errorsIn(list: ListKey, v: Values): Record<string, string> {
  const { needs, missing } = KINDS[list];
  const errors: Record<string, string> = {};
  if (needs.every((k) => !tidy(say(v, k)))) errors[needs[0]] = missing;
  for (const k of ["start", "end"]) if (needsYear(say(v, k))) errors[k] = "Choose the year too.";
  if (!errors.start && !errors.end && !v.now && endsBeforeStart(spanOf(v))) errors.end = "This is before the start date.";
  return errors;
}

function ItemDialog({
  list,
  entry,
  onSave,
  onClose,
}: {
  list: ListKey;
  entry: Values | null;
  onSave: (v: Values) => Promise<unknown>;
  onClose: () => void;
}) {
  const kind = KINDS[list];
  const formId = useId();
  const [was] = useState<Values>(entry ?? kind.blank);
  const [v, setV] = useState(was);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const changed = JSON.stringify(v) !== JSON.stringify(was);

  async function submit() {
    const found = errorsIn(list, v);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setFailed(null);
    try {
      await onSave(v);
      onClose();
    } catch (e) {
      setFailed(errorText(e));
      setBusy(false);
    }
  }
  const close = () => {
    if (busy) return;
    if (changed && !asking) setAsking(true);
    else onClose();
  };

  return (
    <Dialog
      title={entry ? `Edit ${kind.one}` : kind.add}
      onClose={close}
      footer={
        asking ? (
          <>
            <p role="alert" className="mr-auto text-body text-foreground">
              Close without saving?
            </p>
            <Button type="button" variant="quiet-danger" onClick={onClose}>
              Don&apos;t save
            </Button>
            <Button type="button" onClick={() => setAsking(false)}>
              Keep editing
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="secondary" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form={formId} loading={busy}>
              Save {kind.one}
            </Button>
          </>
        )
      }
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <kind.Form
          v={v}
          errors={errors}
          set={(change) => {
            setV((old) => ({ ...old, ...change }));
            setErrors({});
          }}
        />
      </form>
      {failed && (
        <p role="alert" className="text-body text-danger">
          {failed}
        </p>
      )}
    </Dialog>
  );
}

/** Adding, changing and removing entries. Each one opens in a window and is saved from there. */
export function useItems(store: ProfileStore) {
  const toast = useToast();
  const [open, setOpen] = useState<{ list: ListKey; at: number | null; entry: Values | null } | null>(null);

  /** Certificates have no id, so they're found by their place in the list. */
  const find = (now: Entry[], entry: Values, at: number) => {
    const byId = now.findIndex((x) => !!entry.id && valuesOf(x).id === entry.id);
    return byId >= 0 ? byId : entry.id ? -1 : at;
  };

  async function put(v: Values) {
    const { list, at, entry } = open!;
    await store.save((p) => {
      const now = entriesOf(p, list);
      const i = entry && at !== null ? find(now, entry, at) : -1;
      const next = v as unknown as Entry;
      return withEntries(p, list, i >= 0 ? now.map((x, j) => (j === i ? next : x)) : [next, ...now]);
    });
    toast({ tone: "success", message: `The ${KINDS[list].one} is saved.` });
  }

  async function remove(list: ListKey, entry: Values, at: number) {
    try {
      await store.save((p) => {
        const now = entriesOf(p, list);
        const i = find(now, entry, at);
        return withEntries(p, list, now.filter((_, j) => j !== i));
      });
      toast({
        tone: "success",
        message: `The ${KINDS[list].one} is removed.`,
        action: {
          label: "Undo",
          onClick: () => {
            const back = (now: Entry[]) => [...now.slice(0, at), entry as unknown as Entry, ...now.slice(at)];
            store
              .save((p) => withEntries(p, list, back(entriesOf(p, list))))
              .catch((e: unknown) => toast({ tone: "error", message: errorText(e) }));
          },
        },
      });
    } catch (e) {
      toast({ tone: "error", message: errorText(e) });
    }
  }

  return {
    add: (list: ListKey) => setOpen({ list, at: null, entry: null }),
    edit: (list: ListKey, entry: Values, at: number) => setOpen({ list, at, entry }),
    remove,
    dialog: open && <ItemDialog list={open.list} entry={open.entry} onSave={put} onClose={() => setOpen(null)} />,
  };
}
export type ItemActions = ReturnType<typeof useItems>;

/** A list inside the editor. */
export function ItemList({ list, entries, items }: { list: ListKey; entries: Entry[]; items: ItemActions }) {
  const kind = KINDS[list];
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 id={id} className="font-sans text-label font-semibold text-foreground">
          {kind.title}
        </h3>
        <Button type="button" variant="secondary" onClick={() => items.add(list)}>
          <Plus aria-hidden /> {kind.add}
        </Button>
      </div>
      {entries.length === 0 ? (
        <p className="text-body text-muted-foreground">{kind.empty}</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {entries.map(valuesOf).map((v, i) => (
            <li key={say(v, "id") || i} className="flex items-center gap-1 py-3">
              <ItemSummary list={list} values={v} />
              <Button type="button" size="icon" variant="ghost" aria-label={`Edit ${nameOf(list, v)}`} onClick={() => items.edit(list, v, i)}>
                <Pencil aria-hidden />
              </Button>
              <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${nameOf(list, v)}`} onClick={() => void items.remove(list, v, i)}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
