import { Fragment, useEffect, useId, useMemo, useState, type FormEvent, type ReactNode, type Ref } from "react";
import { Lock } from "lucide-react";
import { Field } from "@/components/field";
import { LinkIcon } from "@/components/link-icon";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { ChooseMany, ChooseOne } from "@/components/ui/choice";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";
import { Select } from "@/components/ui/select";
import { useAuth } from "@/context/auth";
import { DETAIL_MAX, tidy } from "@/lib/details";
import { cn, errorText } from "@/lib/utils";
import { BirthDate } from "./birth-date";
import { ageOf } from "./dates";
import { ItemList, LATER, useItems } from "./items";
import { join, linkProblems, split } from "./links";
import * as M from "./model";
import { PhotoField } from "./photo";
import { TagField } from "./tag-field";
import type { ProfileStore } from "./use-profile";

/** The parts of the profile the forms change; lists are saved from their own windows. */
type Group = "about" | "wishes" | "personal" | "skills";
type Changes = { [G in Group]?: Partial<M.Sections[G]> };
const GROUPS: Group[] = ["about", "wishes", "personal", "skills"];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function apply(p: M.Sections, changes: Changes): Partial<M.Sections> {
  return Object.fromEntries(GROUPS.filter((g) => changes[g]).map((g) => [g, { ...p[g], ...changes[g] }]));
}

export interface Draft {
  profile: M.Sections;
  name: string;
}

/** The form as a step on the way to a CV: only what a CV shows, saved when the person goes on. */
export interface FormStep {
  title: string;
  note: string;
  parts: M.SectionId[];
  form: Ref<HTMLFormElement>;
  /** What was typed is saved, or there was nothing to save. */
  onSaved: () => void;
  footer: (busy: boolean) => ReactNode;
}

/** One section of the editor. `onDraft` lets the preview follow what's typed. */
export function SectionForm({
  id,
  store,
  profile,
  onDraft,
  onDirty,
  step,
}: {
  id: M.SectionId;
  store: ProfileStore;
  profile: M.Sections;
  onDraft?: (draft: Draft) => void;
  onDirty: (dirty: boolean) => void;
  step?: FormStep;
}) {
  const { user, saveDetails } = useAuth();
  const toast = useToast();
  const items = useItems(store);
  const [changes, setChanges] = useState<Changes>({});
  const [name, setName] = useState(user?.name ?? "");
  const [links, setLinks] = useState(() => split(profile.about.links));
  /** Changes when saved or undone, so fields that hold half-typed text start again. */
  const [version, setVersion] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const formId = useId();
  const title = step?.title ?? M.SECTIONS.find((s) => s.id === id)!.title;
  const parts = step?.parts ?? [id];

  const p = useMemo<M.Sections>(() => ({ ...profile, ...apply(profile, changes) }), [profile, changes]);
  const renamed = name !== (user?.name ?? "");
  const dirty = renamed || GROUPS.some((g) => !same(p[g], profile[g]));
  useEffect(() => onDraft?.({ profile: p, name }), [p, name, onDraft]);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);

  function set<G extends Group>(group: G, change: Partial<M.Sections[G]>) {
    setErrors({});
    setChanges((c) => ({ ...c, [group]: { ...c[group], ...change } }));
  }
  function startAgain(from: M.Sections, savedName: string) {
    setChanges({});
    setErrors({});
    setName(savedName);
    setLinks(split(from.about.links));
    setVersion((v) => v + 1);
  }

  function problems(): Record<string, string> {
    const found: Record<string, string> = {};
    if (parts.includes("about") && !tidy(name)) found.name = "Enter your name";
    if (parts.includes("links")) Object.assign(found, linkProblems(links, p.about.portfolio));
    if (parts.includes("personal") && p.personal.birth) {
      const age = ageOf(p.personal.birth);
      if (age === null) found.birth = "Choose a real day, month and year, or clear all three.";
      else if (age < 18) found.birth = "Orbit Talent is for people aged 18 or older.";
    }
    return found;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (step && !dirty) return step.onSaved();
    const found = problems();
    setErrors(found);
    const [first] = Object.keys(found);
    if (first) return document.getElementById(`${formId}-${first}`)?.focus();
    setBusy(true);
    try {
      let now = profile;
      if (Object.keys(changes).length) {
        now = await store.save((latest) => apply(latest, changes));
        setChanges({}); // saved, even if the name below isn't
      }
      if (renamed) await saveDetails({ name: tidy(name) });
      startAgain(now, tidy(name));
      if (step) {
        onDirty(false); // so nothing stops the way to the next step
        step.onSaved();
      } else toast({ tone: "success", message: `${title}: saved.` });
    } catch (err) {
      setErrors({ form: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  // ------------------------------------------------------------------------- fields

  const { about, wishes, personal, skills } = p;
  const field = (key: string) => ({ id: `${formId}-${key}`, error: errors[key] });
  const pick = (key: string, label: string, value: string, options: readonly string[], onChange: (v: string) => void) => (
    <div className="space-y-1.5">
      <Label htmlFor={`${formId}-${key}`}>{label}</Label>
      <Select id={`${formId}-${key}`} className="w-full" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose</option>
        {(value && !options.includes(value) ? [value, ...options] : options).map((o) => (
          <option key={o}>{o}</option>
        ))}
      </Select>
    </div>
  );
  const list = (key: M.ListKey) => <ItemList list={key} entries={M.entriesOf(profile, key)} items={items} />;
  const startOptions = (wishes.start && !M.STARTS.includes(wishes.start) ? [wishes.start, ...M.STARTS] : M.STARTS).map((s) => [s, s] as const);

  const body: Record<M.SectionId, () => ReactNode> = {
    about: () => (
      <>
        {!step && <PhotoField store={store} name={name} />}
        <Field {...field("name")} label="Name" autoComplete="name" maxLength={DETAIL_MAX} value={name} onChange={(v) => { setErrors({}); setName(v); }} />
        <Field {...field("headline")} label="Headline" placeholder="Backend Engineer" hint="What you do, in a few words." maxLength={200} value={about.headline} onChange={(headline) => set("about", { headline })} />
        <div className="space-y-1.5">
          <Label htmlFor={`${formId}-summary`}>{step ? "Tell us about yourself" : "Summary"}</Label>
          <Textarea id={`${formId}-summary`} rows={6} maxLength={2000} aria-describedby={`${formId}-summary-help`} value={about.summary} onChange={(e) => set("about", { summary: e.target.value })} />
          <p id={`${formId}-summary-help`} className="text-xs text-muted-foreground">
            {step ? `What do you do, and what are you good at? Write it any way you like. ${LATER}` : "Two or three sentences about your work."}
          </p>
        </div>
      </>
    ),
    experience: () => (
      <>
        {!step && (
          <>
            <ChooseOne label="Career level" options={M.LEVELS} value={about.level} onChange={(level) => set("about", { level })} />
            <div className="sm:w-1/2">
              {pick("years", "Total experience", M.yearsText(about.years), Array.from({ length: 31 }, (_, i) => M.yearsText(i)), (v) => {
                const years = Array.from({ length: 31 }, (_, i) => i).find((i) => M.yearsText(i) === v);
                set("about", { years: years ?? null });
              })}
            </div>
          </>
        )}
        {list("work")}
      </>
    ),
    education: () => (
      <>
        {list("degrees")}
        {list("courses")}
      </>
    ),
    skills: () => (
      <>
        <TagField key={`s-${version}`} label="Skills" commas hint="Put a comma between them, or press Enter." value={skills.skills} onChange={(v) => set("skills", { skills: v })} />
        <TagField key={`l-${version}`} label="Languages" placeholder="Arabic (native)" value={skills.languages} onChange={(languages) => set("skills", { languages })} />
        {list("certificates")}
      </>
    ),
    projects: () => (
      <>
        {list("projects")}
        {list("achievements")}
      </>
    ),
    "looking-for": () => (
      <>
        <ChooseOne label="Your search" options={M.SEARCH} value={wishes.search} onChange={(search) => set("wishes", { search })} />
        <ChooseMany label="Job types" options={M.JOB_TYPES} value={wishes.types} onChange={(types) => set("wishes", { types })} />
        <ChooseMany label="Where you work" options={M.WAYS} value={wishes.ways} onChange={(ways) => set("wishes", { ways })} />
        <TagField key={`r-${version}`} label="Job titles" placeholder="Data engineer" value={wishes.roles} onChange={(roles) => set("wishes", { roles })} />
        <TagField key={`p-${version}`} label="Cities or countries" placeholder="Dubai" value={wishes.places} onChange={(places) => set("wishes", { places })} />
        <div className="grid grid-cols-[1fr_7rem] gap-3">
          <Field
            {...field("salary")}
            label="Lowest monthly salary"
            inputMode="numeric"
            maxLength={9}
            hint="Net, after tax and insurance."
            value={wishes.salary === null ? "" : String(wishes.salary)}
            onChange={(v) => {
              const digits = v.replace(/\D/g, "");
              set("wishes", { salary: digits ? Number(digits) : null });
            }}
          />
          {pick("currency", "Currency", wishes.currency, M.CURRENCIES, (currency) => set("wishes", { currency }))}
        </div>
        <ChooseOne label="Can start" options={startOptions} value={wishes.start} onChange={(start) => set("wishes", { start })} />
        <Field {...field("visa")} label="Visa or work permit" placeholder="Needs a work permit outside Egypt" maxLength={500} value={wishes.visa} onChange={(visa) => set("wishes", { visa })} />
      </>
    ),
    contact: () => (
      <>
        <div className="grid gap-4 sm:grid-cols-2">
          {pick("country", "Country", about.country, M.COUNTRIES, (country) => set("about", { country }))}
          <Field {...field("city")} label="City" maxLength={200} value={about.city} onChange={(city) => set("about", { city })} />
          <Field {...field("phone")} label="Phone" type="tel" autoComplete="tel" maxLength={40} value={about.phone} onChange={(phone) => set("about", { phone })} />
          {!step && <Field {...field("phone2")} label="Second phone" type="tel" maxLength={40} value={about.phone2} onChange={(phone2) => set("about", { phone2 })} />}
        </div>
        {!step && <ChooseOne label="Open to moving for a job" options={M.YES_NO} value={wishes.relocate} onChange={(relocate) => set("wishes", { relocate })} />}
      </>
    ),
    links: () => {
      const change = (part: Partial<typeof links>) => {
        const next = { ...links, ...part };
        setLinks(next);
        set("about", { links: join(next) });
      };
      return (
        <>
          <Field {...field("linkedin")} label="LinkedIn" icon={<LinkIcon link="linkedin.com" />} placeholder="linkedin.com/in/you" maxLength={300} value={links.linkedin} onChange={(linkedin) => change({ linkedin })} />
          <Field {...field("github")} label="GitHub" icon={<LinkIcon link="github.com" />} placeholder="github.com/you" maxLength={300} value={links.github} onChange={(github) => change({ github })} />
          <Field {...field("portfolio")} label="Portfolio or website" icon={<LinkIcon link={about.portfolio} />} maxLength={300} value={about.portfolio} onChange={(portfolio) => set("about", { portfolio })} />
          <TagField key={`o-${version}`} label="Other social links" error={errors.other} icon={(l) => <LinkIcon link={l} />} hint="Your page on X, Behance, Medium, YouTube and others. Press Enter to add each one." maxLength={300} value={links.other} onChange={(other) => change({ other })} />
        </>
      );
    },
    personal: () => (
      <>
        <p className="flex gap-2.5 rounded-md bg-accent px-4 py-3 text-body text-accent-foreground">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          We ask because some employers do. You can change or clear any of it. It never goes to the AI, never changes a score, and stays off your public profile unless you switch it on there.
        </p>
        <BirthDate value={personal.birth} error={errors.birth} onChange={(birth) => set("personal", { birth })} />
        <ChooseOne label="Gender" options={M.GENDERS} value={personal.gender} onChange={(gender) => set("personal", { gender })} />
        <div className="sm:w-1/2">{pick("nationality", "Nationality", personal.nationality, M.COUNTRIES, (nationality) => set("personal", { nationality }))}</div>
        <ChooseOne label="Military service" options={M.MILITARY} value={personal.military} onChange={(military) => set("personal", { military })} />
        <ChooseOne label="Marital status" options={M.MARITAL_ANSWERS} value={personal.marital} onChange={(marital) => set("personal", { marital })} />
        <ChooseOne label="Driving licence" options={M.YES_NO} value={personal.licence} onChange={(licence) => set("personal", { licence })} />
        <p className="text-caption text-muted-foreground">Press a chosen answer again to clear it.</p>
      </>
    ),
  };
  const onlyLists = id === "education" || id === "projects";

  return (
    <>
      <form ref={step?.form} onSubmit={(e) => void submit(e)} noValidate aria-labelledby={`${formId}-title`} className="rounded-lg border border-border bg-card">
        <div className="space-y-6 p-4 sm:p-6">
          <h2 id={`${formId}-title`} className="text-title-md text-foreground">
            {title}
          </h2>
          {step && <p className="!mt-1 max-w-prose text-body text-muted-foreground">{step.note}</p>}
          {parts.map((part) => (
            <Fragment key={part}>{body[part]()}</Fragment>
          ))}
          {errors.form && (
            <p role="alert" className="text-body text-danger">
              {errors.form}
            </p>
          )}
        </div>
        {step?.footer(busy)}
        {!step && !onlyLists && (
          <div
            className={cn(
              "flex items-center justify-end gap-2 rounded-b-lg border-t border-border bg-card px-4 py-3 sm:px-6",
              dirty && "sticky bottom-[calc(57px+env(safe-area-inset-bottom))] z-10 lg:bottom-0"
            )}
          >
            <p role="status" className="mr-auto text-caption text-muted-foreground">
              {dirty ? "Not saved yet" : ""}
            </p>
            {dirty && (
              <Button type="button" variant="ghost" disabled={busy} onClick={() => startAgain(profile, user?.name ?? "")}>
                Undo changes
              </Button>
            )}
            <Button type="submit" loading={busy} disabled={!dirty}>
              Save
            </Button>
          </div>
        )}
      </form>
      {items.dialog}
    </>
  );
}
