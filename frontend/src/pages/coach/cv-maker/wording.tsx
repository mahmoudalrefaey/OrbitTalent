import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Sparkles } from "lucide-react";
import { api, type CandidateProfile, type Wording as Words, type WordingPart } from "@/api/client";
import { PrivacyLink } from "@/components/cv-consent";
import { InlineAlert } from "@/components/feedback";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";
import { resetDate } from "@/components/settings/subscription";
import { resetPolling } from "@/lib/poll";
import { cn, errorText } from "@/lib/utils";
import { useItems, valuesOf, type ItemActions } from "../profile/items";
import { entriesOf, type ListKey } from "../profile/model";
import { ProfileState } from "../profile/state";
import type { ProfileStore } from "../profile/use-profile";
import { POLL, improving, useWording } from "./use-wording";

const KIND: Record<string, string> = { summary: "Summary", work: "Work", education: "Education", projects: "Projects" };
const LISTS: Record<string, ListKey[]> = { work: ["work"], education: ["degrees", "courses"], projects: ["projects"] };

/** Better wording, with AI: ask for it, then compare each part and choose. */
export function WordingStep({
  store,
  profile,
  onDirty,
  onSummary,
}: {
  store: ProfileStore;
  profile: CandidateProfile;
  onDirty: (dirty: boolean) => void;
  /** Change the summary: it has its own step. */
  onSummary: () => void;
}) {
  const qc = useQueryClient();
  const { wording: w, isError, refetch, show } = useWording();
  const items = useItems({
    ...store,
    save: async (change) => {
      const now = await store.save(change);
      await refetch(); // what they wrote is new now
      return now;
    },
  });
  const improve = useMutation({
    mutationFn: api.improveWording,
    onSuccess: async (now) => {
      resetPolling(POLL);
      await show(now);
      void qc.invalidateQueries({ queryKey: ["coach-usage"] });
    },
    onError: () => void refetch(),
  });

  // Parts with an open text box. Leaving would lose what's typed there.
  const open = useRef(new Set<string>());
  const editing = useCallback(
    (id: string, now: boolean) => {
      if (now) open.current.add(id);
      else open.current.delete(id);
      onDirty(open.current.size > 0);
    },
    [onDirty]
  );

  if (!w) return <ProfileState what="Your wording" failed={isError} retry={() => void refetch()} />;

  const busy = improving(w);
  const fresh = w.parts.filter((p) => p.state === "new").length;
  const better = w.parts.filter((p) => p.state === "improved").length;
  const change = (id: string) => changeOriginal(id, profile, items, onSummary);

  return (
    <div className="space-y-6">
      {w.parts.length === 0 ? (
        <InlineAlert title="There's nothing to improve yet">
          Tell us about yourself, or write what you did in a job or a project. Then come back here.
        </InlineAlert>
      ) : busy ? (
        <section role="status" className="flex items-start gap-4 rounded-xl bg-accent p-5 sm:p-7">
          <Loader2 className="mt-1 h-6 w-6 shrink-0 animate-spin text-foreground" aria-hidden />
          <div>
            <h3 className="text-title-md text-foreground">{w.waiting ? "The AI is busy" : "Improving your wording…"}</h3>
            <p className="mt-1 max-w-prose text-body text-copy">
              {w.waiting
                ? "We'll try again on our own. You can wait, or go on with your own words and come back later."
                : "This usually takes under a minute. You can go on and come back."}
            </p>
          </div>
        </section>
      ) : (
        <>
          {w.status === "failed" && (
            <InlineAlert tone="error" title="Your wording wasn't improved">
              {w.error}
            </InlineAlert>
          )}
          {fresh > 0 ? (
            <Ask w={w} fresh={fresh} again={better > 0} loading={improve.isPending} onAsk={() => improve.mutate()} show={show} />
          ) : (
            better > 0 && (
              <p className="max-w-prose text-body text-copy">
                Read each part. Your CV uses the version you choose here, and your profile keeps your own words.
              </p>
            )
          )}
          {improve.isError && (
            <InlineAlert tone="error" title="That didn't work">
              {errorText(improve.error)}
            </InlineAlert>
          )}
        </>
      )}
      {w.parts.length > 0 && (
        <ul className="space-y-5" aria-label="Your words">
          {w.parts.map((p) => (
            // A changed original is a new part, so nothing half-typed stays from the old one.
            <li key={`${p.id} ${p.original} ${p.improved}`}>
              <Part p={p} locked={busy} show={show} onChange={() => change(p.id)} onEditing={editing} />
            </li>
          ))}
        </ul>
      )}
      {(busy || fresh === 0) && <Website agreed={w.websites} show={show} />}
      {items.dialog}
    </div>
  );
}

function changeOriginal(id: string, profile: CandidateProfile, items: ItemActions, onSummary: () => void) {
  if (id === "summary") return onSummary();
  const [kind, ...rest] = id.split(":");
  for (const list of LISTS[kind] ?? []) {
    const entries = entriesOf(profile, list).map(valuesOf);
    const at = entries.findIndex((e) => e.id === rest.join(":"));
    if (at >= 0) return items.edit(list, entries[at], at);
  }
}

function Ask({ w, fresh, again, loading, onAsk, show }: { w: Words; fresh: number; again: boolean; loading: boolean; onAsk: () => void; show: (w: Words) => Promise<void> }) {
  const left = Math.max(0, w.limit - w.used);
  return (
    <section aria-labelledby="ask" className="rounded-xl bg-accent p-5 sm:p-7">
      <h3 id="ask" className="text-title-md text-foreground">
        {again ? (fresh === 1 ? "One part is new or changed" : `${fresh} parts are new or changed`) : "Now let AI improve the wording"}
      </h3>
      <p className="mt-1.5 max-w-prose text-body text-copy">
        It makes what you wrote clearer and more professional. It must not add anything you didn&apos;t write. You check every part and choose what goes on your CV.
      </p>
      <Website agreed={w.websites} show={show} className="mt-4" />
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button size="lg" loading={loading} disabled={left === 0} onClick={onAsk}>
          <Sparkles aria-hidden /> Improve my CV
        </Button>
        <span className="text-label text-copy">
          {left === 0
            ? `You've used your ${w.limit} free improvements this month. You get ${w.limit} more on ${resetDate()}.`
            : `Free. ${left} of ${w.limit} left this month.`}
        </span>
      </div>
      <p className="mt-4 max-w-prose text-caption text-copy">
        AI gets these parts without your name, contact details or personal details. <PrivacyLink>Privacy policy</PrivacyLink>.
      </p>
    </section>
  );
}

/** Only for someone with their own website. They can change their mind here at any time. */
function Website({ agreed, show, className }: { agreed: boolean | null; show: (w: Words) => Promise<void>; className?: string }) {
  const toast = useToast();
  // Shown from the click on, until the answer is here.
  const [picked, setPicked] = useState<boolean | null>(null);
  const site = useMutation({
    mutationFn: api.letAiSeeWebsite,
    onSuccess: show,
    onError: (e) => toast({ tone: "error", message: errorText(e) }),
    onSettled: () => setPicked(null),
  });
  if (agreed === null) return null;
  return (
    <label className={cn("flex max-w-prose cursor-pointer items-start gap-3 text-body text-foreground", className)}>
      <input
        type="checkbox"
        checked={picked ?? agreed}
        disabled={site.isPending}
        onChange={(e) => {
          setPicked(e.target.checked);
          site.mutate(e.target.checked);
        }}
        className="mt-0.5 h-5 w-5 shrink-0 accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      />
      <span>
        AI may see the address of my own website in my CVs.
        <span className="block text-caption text-copy">It can&apos;t open the site. Your social links are never sent.</span>
      </span>
    </label>
  );
}

const WHY: Partial<Record<WordingPart["state"], string>> = {
  kept: "Your own words stay here. We found no better version that says only what you wrote.",
  private: "This part has private details, such as a phone number, an address or a link, so we don't send it to the AI. Take them out to improve it.",
};

function Part({
  p,
  locked,
  show,
  onChange,
  onEditing,
}: {
  p: WordingPart;
  locked: boolean;
  show: (w: Words) => Promise<void>;
  onChange: () => void;
  onEditing: (id: string, now: boolean) => void;
}) {
  const id = useId();
  const toast = useToast();
  const [draft, setDraft] = useState<string | null>(null);
  // Shown from the click on, until the answer is here.
  const [picked, setPicked] = useState<boolean | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const isOpen = draft !== null;
  useEffect(() => {
    if (!isOpen) return;
    onEditing(p.id, true);
    box.current?.focus();
    return () => onEditing(p.id, false);
  }, [isOpen, p.id, onEditing]);

  const choose = useMutation({
    mutationFn: (now: { own: boolean; text: string }) => api.chooseWords({ id: p.id, ...now }),
    onSuccess: async (w) => {
      await show(w);
      setDraft(null);
    },
    onError: (e) => toast({ tone: "error", message: errorText(e) }),
    onSettled: () => setPicked(null),
  });
  const own = picked ?? p.own;
  function pick(mine: boolean) {
    setPicked(mine);
    choose.mutate({ own: mine, text: p.text });
  }
  const kind = KIND[p.id.split(":")[0]] ?? "";
  const improved = p.text || p.improved;

  return (
    <article aria-labelledby={`${id}-title`} className="rounded-lg border border-border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4">
        <div className="min-w-0 py-1.5 [overflow-wrap:anywhere]">
          {p.title !== kind && <p className="text-caption text-muted-foreground">{kind}</p>}
          <h3 id={`${id}-title`} dir="auto" className="font-sans text-title-sm text-foreground">
            {p.title}
          </h3>
        </div>
        <Button variant="ghost" className="-mx-3 px-3 text-link" disabled={locked} aria-label={`Change what I wrote: ${p.title}`} onClick={onChange}>
          Change what I wrote
        </Button>
      </div>

      {p.state !== "improved" ? (
        <>
          <Said>{p.original}</Said>
          {WHY[p.state] && <p className="mt-3 max-w-prose text-caption text-muted-foreground">{WHY[p.state]}</p>}
        </>
      ) : isOpen ? (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) choose.mutate({ own: false, text: draft });
          }}
        >
          <Label htmlFor={`${id}-box`}>Improved wording</Label>
          <Textarea
            ref={box}
            id={`${id}-box`}
            dir="auto"
            rows={Math.min(12, Math.max(4, draft.split("\n").length + 2))}
            maxLength={p.id === "summary" ? 2000 : 3000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={choose.isPending} disabled={!draft.trim()}>
              Use this
            </Button>
            <Button type="button" variant="ghost" disabled={choose.isPending} onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <fieldset disabled={choose.isPending}>
          <legend className="sr-only">Which words go on your CV?</legend>
          <div className="mt-2 grid gap-3 lg:grid-cols-2">
            <Version name={id} label="Your own words" on={own} text={p.original} onPick={() => pick(true)} />
            <Version
              name={id}
              label={p.text ? "Improved, with your changes" : "Improved wording"}
              on={!own}
              text={improved}
              onPick={() => pick(false)}
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-x-2">
            <Button variant="ghost" className="-ml-3 px-3" aria-label={`Edit the improved wording: ${p.title}`} onClick={() => setDraft(improved)}>
              <Pencil aria-hidden /> Edit the improved wording
            </Button>
            {p.text && (
              <Button variant="ghost" className="px-3" onClick={() => choose.mutate({ own: false, text: "" })}>
                Undo my changes
              </Button>
            )}
          </div>
        </fieldset>
      )}

      {p.question && !isOpen && (
        <div className="mt-3 rounded-md bg-secondary px-4 py-3">
          <p className="text-label font-semibold text-foreground">This would make it stronger</p>
          <p dir="auto" className="mt-0.5 max-w-prose text-body text-copy">
            {p.question}
          </p>
          <Button variant="ghost" className="-ml-3 px-3 text-link" disabled={locked} aria-label={`Add the answer: ${p.title}`} onClick={onChange}>
            Add the answer
          </Button>
        </div>
      )}
    </article>
  );
}

function Said({ children }: { children: string }) {
  return (
    <span dir="auto" className="block whitespace-pre-line text-body text-copy [overflow-wrap:anywhere]">
      {children}
    </span>
  );
}

function Version({ name, label, on, text, onPick }: { name: string; label: string; on: boolean; text: string; onPick: () => void }) {
  const id = useId();
  return (
    <label
      className={cn(
        "flex cursor-pointer flex-col gap-2 rounded-md border p-4 transition-colors duration-quick focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background",
        on ? "border-foreground shadow-[0_0_0_1px_hsl(var(--foreground))]" : "border-input hover:border-foreground/60"
      )}
    >
      <span className="flex items-center gap-2.5">
        <input type="radio" name={name} checked={on} onChange={onPick} aria-labelledby={id} aria-describedby={`${id}-text`} className="h-5 w-5 shrink-0 accent-foreground focus-visible:outline-none" />
        <span id={id} className="text-label font-semibold text-foreground">
          {label}
        </span>
      </span>
      <span id={`${id}-text`}>
        <Said>{text}</Said>
      </span>
    </label>
  );
}
