import { useId, useState, type FormEvent, type ReactNode } from "react";
import type { CandidateProfile } from "@/api/client";
import { InlineAlert } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { errorText } from "@/lib/utils";

type Sections = Omit<CandidateProfile, "fill">;
/** Saves one section and returns the profile as it is now. */
export type SaveSection = (section: object, message: string) => Promise<CandidateProfile>;

export function SectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <Card>
        <CardHeader>
          <CardTitle id={id}>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent className="space-y-4">{children}</CardContent>
      </Card>
    </section>
  );
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A section the person fills in and saves as a whole. If it changes elsewhere on the page (they
 *  fill from a CV, or clear the profile), the fields they haven't touched follow. */
export function FormSection<K extends "about" | "skills" | "wishes">({
  name,
  title,
  description,
  message,
  saved,
  save,
  children,
}: {
  name: K;
  title: string;
  description?: ReactNode;
  message: string;
  saved: Sections[K];
  save: SaveSection;
  /** `version` changes with each save: use it as a key for fields that hold half-typed text. */
  children: (draft: Sections[K], set: (change: Partial<Sections[K]>) => void, version: number) => ReactNode;
}) {
  const [draft, setDraft] = useState(saved);
  const [before, setBefore] = useState(saved);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!same(before, saved)) {
    const keys = Object.keys(saved) as (keyof Sections[K])[];
    const next = { ...draft };
    for (const k of keys) if (same(draft[k], before[k])) next[k] = saved[k];
    setBefore(saved);
    setDraft(next);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const now = await save({ [name]: draft }, message);
      setDraft(now[name]);
      setBefore(now[name]);
      setVersion((v) => v + 1);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard title={title} description={description}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {children(draft, (change) => setDraft((d) => ({ ...d, ...change })), version)}
        {error && (
          <InlineAlert tone="error" title="That wasn't saved">
            {error}
          </InlineAlert>
        )}
        <Button type="submit" variant="secondary" loading={busy} disabled={same(draft, saved)}>
          Save
        </Button>
      </form>
    </SectionCard>
  );
}
