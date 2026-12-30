import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Pencil } from "lucide-react";
import type { CV, CandidateProfile, ProfileFacts, Suggested } from "@/api/client";
import { PrivacyLink } from "@/components/cv-consent";
import { Field } from "@/components/field";
import { InlineAlert } from "@/components/feedback";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { cvName } from "../shared";
import { ItemFields, ItemSummary, KINDS, nameOf, valuesOf, type ListKey, type Values } from "./items";
import { SectionCard } from "./section";
import { TagField } from "./tag-field";

/** What the person ticked; "about" carries only the ticked fields. */
export type Chosen = Partial<Omit<ProfileFacts, "about" | "skills">> & {
  about?: Partial<ProfileFacts["about"]>;
  skills?: Partial<ProfileFacts["skills"]>;
};

interface Props {
  profile: CandidateProfile;
  cvs: CV[];
  busy: boolean;
  error: string | null;
  onFill: (cvId: number) => void;
  onAccept: (chosen: Chosen) => void;
  onDiscard: () => void;
}

export function FillSection({ profile, cvs, busy, error, onFill, onAccept, onDiscard }: Props) {
  const { fill } = profile;
  const readable = cvs.filter((c) => c.parse_status !== "failed");
  const [chosen, setChosen] = useState<number | null>(null);
  const cvId = chosen ?? fill?.cv_id ?? readable[0]?.id;
  const id = useId();
  const reading = fill?.status === "pending" || fill?.status === "processing";

  return (
    <SectionCard
      title="Fill from my CV"
      description={
        fill?.status === "ready"
          ? "Tick what's right and change anything you like. Nothing is saved until you add it."
          : "We suggest details from your CV, and you choose what to keep."
      }
    >
      {error && (
        <InlineAlert tone="error" title="That didn't work">
          {error}
        </InlineAlert>
      )}
      {fill?.status === "failed" && (
        <InlineAlert tone="error" title="We couldn't read this CV">
          {fill.error}
        </InlineAlert>
      )}
      {reading ? (
        <InlineAlert
          tone="info"
          title={fill.waiting ? "Google's AI is busy" : "Reading your CV…"}
          action={
            <Button size="sm" variant="secondary" onClick={onDiscard} disabled={busy}>
              Stop
            </Button>
          }
        >
          {fill.waiting
            ? "We'll try again on our own. You can leave this page and come back."
            : "This usually takes under a minute."}
        </InlineAlert>
      ) : fill?.status === "ready" && fill.suggested ? (
        <Review key={fill.cv_id} found={fill.suggested} mine={profile} busy={busy} onAccept={onAccept} onDiscard={onDiscard} />
      ) : readable.length === 0 ? (
        <Link to="/me" className={buttonVariants({ variant: "secondary" })}>
          Upload a CV
        </Link>
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor={id}>CV</Label>
              <Select id={id} className="w-full" value={cvId} onChange={(e) => setChosen(Number(e.target.value))}>
                {readable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {cvName(c)}
                  </option>
                ))}
              </Select>
            </div>
            <Button loading={busy} onClick={() => cvId !== undefined && onFill(cvId)}>
              Fill from my CV
            </Button>
          </div>
          <p className="text-caption text-muted-foreground">
            Google&apos;s AI reads this CV without your name or contact details.{" "}
            <PrivacyLink>Privacy policy</PrivacyLink>.
          </p>
        </>
      )}
    </SectionCard>
  );
}

// ---------------------------------------------------------------------------- choosing

const ABOUT = [
  ["headline", "Headline"],
  ["city", "City"],
  ["country", "Country"],
  ["phone", "Phone"],
  ["links", "Links"],
  ["summary", "Summary"],
] as const;
type AboutKey = (typeof ABOUT)[number][0];
const SKILLS = [
  ["skills", "Skills"],
  ["languages", "Languages"],
  ["certificates", "Certificates"],
] as const;
const LISTS: ListKey[] = ["work", "education", "projects"];
const MAX_LINKS = 8;

function Review({
  found,
  mine,
  busy,
  onAccept,
  onDiscard,
}: {
  found: Suggested;
  mine: CandidateProfile;
  busy: boolean;
  onAccept: (chosen: Chosen) => void;
  onDiscard: () => void;
}) {
  const id = useId();
  // Links are added to the ones already there; every other detail replaces the old one.
  const newLinks = found.about.links.filter((l) => !mine.about.links.includes(l));
  const details = ABOUT.filter(([k]) =>
    k === "links" ? newLinks.length > 0 : found.about[k] && found.about[k] !== mine.about[k]
  );
  const [about, setAbout] = useState({ ...found.about, links: newLinks });
  const [lists, setLists] = useState<Record<ListKey, Values[]>>(() => ({
    work: found.work.map(valuesOf),
    education: found.education.map(valuesOf),
    projects: found.projects.map(valuesOf),
  }));
  const [editing, setEditing] = useState<string | null>(null);
  // Ticked to start with, unless it would replace something the person wrote.
  const [off, setOff] = useState<Set<string>>(
    () => new Set(details.filter(([k]) => k !== "links" && mine.about[k]).map(([k]) => k))
  );
  const toggle = (key: string) =>
    setOff((s) => {
      const next = new Set(s);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const already = (list: ListKey, i: number) => found[list][i]?.already;
  const nothing =
    details.length === 0 &&
    LISTS.every((l) => found[l].every((x) => x.already)) &&
    SKILLS.every(([k]) => found.skills[k].length === 0);

  function chosen(): Chosen {
    const out: Record<string, unknown> = {};
    const ticked = details.filter(([k]) => !off.has(k));
    if (ticked.length)
      out.about = Object.fromEntries(
        ticked.map(([k]) => [k, k === "links" ? [...mine.about.links, ...about.links].slice(0, MAX_LINKS) : about[k]])
      );
    for (const list of LISTS) {
      const picked = lists[list]
        .filter((_, i) => !already(list, i) && !off.has(`${list}-${i}`))
        .map((v) => Object.fromEntries(Object.entries(v).filter(([k]) => k !== "already")));
      if (picked.length) out[list] = picked;
    }
    const skills = SKILLS.map(([k]) => [k, found.skills[k].filter((s) => !off.has(`${k}-${s}`))] as const).filter(
      ([, picked]) => picked.length
    );
    if (skills.length) out.skills = Object.fromEntries(skills);
    return out;
  }

  if (nothing)
    return (
      <>
        <p className="text-body text-foreground">
          We didn&apos;t find anything new. What we found is already in your profile.
        </p>
        <Button variant="secondary" onClick={onDiscard} loading={busy}>
          Done
        </Button>
      </>
    );

  const picks = chosen();
  const field = (k: AboutKey, label: string) => {
    if (k === "links")
      return (
        <TagField label={label} value={about.links} maxLength={300} onChange={(links) => setAbout({ ...about, links })} />
      );
    if (k === "summary")
      return (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-summary`}>{label}</Label>
          <Textarea
            id={`${id}-summary`}
            rows={4}
            maxLength={2000}
            value={about.summary}
            onChange={(e) => setAbout({ ...about, summary: e.target.value })}
          />
        </div>
      );
    return (
      <Field
        id={`${id}-${k}`}
        label={label}
        maxLength={k === "phone" ? 40 : 200}
        value={about[k]}
        onChange={(v) => setAbout({ ...about, [k]: v })}
      />
    );
  };

  return (
    <div className="space-y-6">
      {details.length > 0 && (
        <Group title="About you">
          {details.map(([k, label]) => (
            <Row key={k} label={`Use this ${label.toLowerCase()}`} on={!off.has(k)} onToggle={() => toggle(k)}>
              {field(k, label)}
              {k !== "links" && mine.about[k] && (
                <p className="mt-1 text-caption text-muted-foreground [overflow-wrap:anywhere]">Replaces: {mine.about[k]}</p>
              )}
            </Row>
          ))}
        </Group>
      )}

      {LISTS.filter((l) => lists[l].length > 0).map((list) => (
        <Group key={list} title={KINDS[list].title}>
          {lists[list].map((v, i) => {
            const key = `${list}-${i}`;
            const name = nameOf(list, v) || `${KINDS[list].title} ${i + 1}`;
            if (already(list, i))
              return (
                <li key={key} className="ps-7">
                  <ItemSummary list={list} values={{ ...v, details: "" }} />
                  <p className="text-caption text-muted-foreground">Already in your profile</p>
                </li>
              );
            return (
              <Row key={key} label={`Add ${name}`} on={!off.has(key)} onToggle={() => toggle(key)}>
                {editing === key ? (
                  <div className="space-y-3">
                    <ItemFields
                      list={list}
                      values={v}
                      onChange={(next) => setLists({ ...lists, [list]: lists[list].map((x, j) => (j === i ? next : x)) })}
                    />
                    <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>
                      Done
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <ItemSummary list={list} values={v} />
                    <Button size="icon-sm" variant="ghost" aria-label={`Edit ${name}`} onClick={() => setEditing(key)}>
                      <Pencil aria-hidden />
                    </Button>
                  </div>
                )}
              </Row>
            );
          })}
        </Group>
      ))}

      {SKILLS.filter(([k]) => found.skills[k].length > 0).map(([k, label]) => (
        <Group key={k} title={label} chips>
          {found.skills[k].map((s) => (
            <li key={s}>
              <label
                className={cn(
                  "inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1 text-caption font-medium [overflow-wrap:anywhere]",
                  off.has(`${k}-${s}`)
                    ? "border-border text-muted-foreground"
                    : "border-primary bg-primary-tint text-primary-tint-foreground"
                )}
              >
                <Tick checked={!off.has(`${k}-${s}`)} onChange={() => toggle(`${k}-${s}`)} />
                {s}
              </label>
            </li>
          ))}
        </Group>
      ))}

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => onAccept(picks)} loading={busy} disabled={Object.keys(picks).length === 0}>
          Add to my profile
        </Button>
        <Button variant="ghost" onClick={onDiscard} disabled={busy}>
          Discard
        </Button>
      </div>
    </div>
  );
}

function Group({ title, chips, children }: { title: string; chips?: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-3">
      <h3 id={id} className="font-sans text-label font-semibold text-foreground">
        {title}
      </h3>
      <ul aria-labelledby={id} className={chips ? "flex flex-wrap gap-2" : "space-y-4"}>
        {children}
      </ul>
    </div>
  );
}

function Row({
  label,
  on,
  onToggle,
  children,
}: {
  label: string;
  on: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <li className="flex items-start gap-3">
      <Tick checked={on} onChange={onToggle} label={label} className="mt-1" />
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}

function Tick({
  checked,
  onChange,
  label,
  className,
}: {
  checked: boolean;
  onChange: () => void;
  label?: string;
  className?: string;
}) {
  return (
    <input
      type="checkbox"
      checked={checked}
      onChange={onChange}
      aria-label={label}
      className={cn(
        "h-4 w-4 shrink-0 cursor-pointer rounded-sm accent-[hsl(var(--primary-strong))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:[color-scheme:dark]",
        className
      )}
    />
  );
}
