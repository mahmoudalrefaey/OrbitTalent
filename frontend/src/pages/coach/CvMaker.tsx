import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Download, Eye, Pencil } from "lucide-react";
import { api, type CandidateProfile, type CvChoices, type CvMaker as Maker } from "@/api/client";
import { InlineAlert } from "@/components/feedback";
import { useToast } from "@/components/toast";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { useAuth } from "@/context/auth";
import { cn, errorText } from "@/lib/utils";
import { Choices } from "./cv-maker/choices";
import { CvPages } from "./cv-maker/preview";
import { FORMS, STEPS, StepList, type StepId } from "./cv-maker/steps";
import { improving, useWording } from "./cv-maker/use-wording";
import { WordingStep } from "./cv-maker/wording";
import { SectionForm } from "./profile/section-form";
import { ProfileState } from "./profile/state";
import { useUnsaved } from "./profile/unsaved";
import { useProfile, type ProfileStore } from "./profile/use-profile";

/** /me/cvs/new: write what goes on the CV, let AI improve the wording, then choose a design. What's
 *  typed is saved in the profile. `?step=` is where someone is; `?from=` starts at the design, with
 *  the choices of a CV made earlier. */
export default function CvMaker() {
  const store = useProfile();
  const { profile } = store;
  return (
    <div>
      <Link to="/me/cvs" className={cn(buttonVariants({ variant: "ghost" }), "-ml-3 px-3")}>
        <ArrowLeft aria-hidden /> My CVs
      </Link>
      <h1 className="mb-5 mt-1 text-title-lg text-foreground">Make a CV</h1>
      {profile ? <Steps store={store} profile={profile} /> : <ProfileState failed={store.isError} retry={() => void store.refetch()} />}
    </div>
  );
}

function Steps({ store, profile }: { store: ProfileStore; profile: CandidateProfile }) {
  const [params, setParams] = useSearchParams();
  const from = Number(params.get("from")) || undefined;
  const now = STEPS.find((s) => s.id === params.get("step"))?.id ?? (from ? "design" : "about");
  const next = STEPS[STEPS.findIndex((s) => s.id === now) + 1];
  const { wording } = useWording();
  const { dirty, onDirty, dialog } = useUnsaved((a, b) => a.pathname !== b.pathname || a.search !== b.search);
  const form = useRef<HTMLFormElement>(null);
  /** Where to go once the form is saved. */
  const target = useRef<StepId>(now);

  function open(step: StepId) {
    setParams((p) => {
      p.set("step", step);
      return p;
    });
  }
  function go(step: StepId) {
    if (step === now) return;
    target.current = step;
    if (dirty.current && form.current) form.current.requestSubmit();
    else open(step);
  }

  // Each step starts at its top, and a screen reader starts at its title.
  const title = useRef<HTMLDivElement>(null);
  const shown = useRef(now);
  useEffect(() => {
    if (shown.current === now) return;
    shown.current = now;
    window.scrollTo({ top: 0 });
    title.current?.focus({ preventScroll: true });
  }, [now]);

  const at = STEPS.findIndex((s) => s.id === now);
  const step = FORMS[now];
  const back = at > 0 && (
    <Button type="button" variant="ghost" className="-ml-3 px-3" onClick={() => go(STEPS[at - 1].id)}>
      <ArrowLeft aria-hidden /> Back
    </Button>
  );
  const choicesLeft = now === "wording" && !!wording?.parts.length && !wording.parts.some((p) => p.state === "improved");

  return (
    <>
      <StepList now={now} profile={profile} worded={!!wording?.parts.some((p) => p.state === "improved")} onGo={go} />
      <div ref={title} tabIndex={-1} role="group" aria-label={`Step ${at + 1} of ${STEPS.length}: ${STEPS[at].title}`} className="mt-6 focus:outline-none">
        {step ? (
          <div className="max-w-[720px]">
            <SectionForm
              key={now}
              id={step.parts[0]}
              store={store}
              profile={profile}
              onDirty={onDirty}
              step={{
                ...step,
                form,
                onSaved: () => open(target.current),
                footer: (busy) => (
                  <div className="flex items-center justify-between gap-2 rounded-b-lg border-t border-border px-4 py-3 sm:px-6">
                    {back || <span />}
                    <Button type="submit" loading={busy} onClick={() => (target.current = next.id)}>
                      Next: {next.title} <ArrowRight aria-hidden />
                    </Button>
                  </div>
                ),
              }}
            />
            <p className="mt-3 text-caption text-muted-foreground">What you write is saved in your profile when you go to another step.</p>
          </div>
        ) : now === "wording" ? (
          <div className="max-w-[960px]">
            <h2 className="mb-4 text-title-md text-foreground">Better wording, with AI</h2>
            <WordingStep store={store} profile={profile} onDirty={onDirty} onSummary={() => go("about")} />
            <div className="mt-6 flex items-center justify-between gap-2 border-t border-border pt-4">
              {back}
              <Button variant={choicesLeft ? "secondary" : "default"} onClick={() => go("design")}>
                {choicesLeft ? "Use my own words" : "Next: Design"} <ArrowRight aria-hidden />
              </Button>
            </div>
          </div>
        ) : (
          <Design key={from ?? 0} from={from} onGo={go} />
        )}
      </div>
      {dialog}
    </>
  );
}

function Design({ from, onGo }: { from?: number; onGo: (step: StepId) => void }) {
  const { data: maker, isError, refetch } = useQuery({
    queryKey: ["cv-maker", "offer", from],
    queryFn: () => api.cvMaker(from),
    // The profile may have changed since, so an older answer isn't shown first.
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (isError)
    return (
      <InlineAlert
        tone="error"
        title="This page didn't load"
        action={
          <Button size="sm" variant="secondary" onClick={() => void refetch()}>
            Try again
          </Button>
        }
      >
        Check your connection and try again.
      </InlineAlert>
    );
  if (!maker)
    return (
      <div role="status" aria-label="Loading" className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <Skeleton className="h-96" />
        <Skeleton className="hidden aspect-[210/297] lg:block" />
      </div>
    );
  return maker.missing.length > 0 ? <NotYet missing={maker.missing} onGo={onGo} /> : <Make maker={maker} from={from} onGo={onGo} />;
}

const ADD: Record<Maker["missing"][number], { text: string; to: StepId; link: string }> = {
  name: { text: "Your name.", to: "about", link: "Add your name" },
  history: { text: "A job, a degree, a course or a project.", to: "work", link: "Add your work" },
  more: { text: "A little more text: a few words about you, your skills, or what you did in a job.", to: "about", link: "Tell us about yourself" },
};

function NotYet({ missing, onGo }: { missing: Maker["missing"]; onGo: (step: StepId) => void }) {
  return (
    <section aria-labelledby="not-yet" className="max-w-2xl rounded-xl border border-border bg-card p-6 sm:p-8">
      <h2 id="not-yet" className="text-title-md text-foreground">
        Your CV needs a bit more first
      </h2>
      <p className="mt-2 text-body text-copy">Add these, then come back to this step:</p>
      <ul className="mt-4 divide-y divide-border border-y border-border">
        {missing.map((m) => (
          <li key={m} className="flex flex-col items-start justify-between gap-x-6 py-2 sm:flex-row sm:items-center">
            <span className="text-body text-foreground">{ADD[m].text}</span>
            <Button variant="ghost" className="-mx-3 shrink-0 px-3 text-link" onClick={() => onGo(ADD[m].to)}>
              {ADD[m].link} <ArrowRight aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Make({ maker, from, onGo }: { maker: Maker; from?: number; onGo: (step: StepId) => void }) {
  const last = ["cv-maker", "choices", from ?? 0];
  const { user } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [seeing, setSeeing] = useState(false);
  // Someone who goes back to an earlier step finds their choices as they left them.
  const [choices, setChoices] = useState<CvChoices>(
    () => qc.getQueryData<CvChoices>(last) ?? (maker.choices as CvChoices)
  );
  const shown = useSettled(choices, 450);

  function choose(next: CvChoices) {
    setChoices(next);
    qc.setQueryDefaults(last, { gcTime: Infinity });
    qc.setQueryData(last, next);
  }

  // Improved words that arrive while someone is here go on the CV, so it's shown again.
  const { wording } = useWording();
  const busy = improving(wording);
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) void qc.invalidateQueries({ queryKey: ["cv-maker", "preview"] });
    wasBusy.current = busy;
  }, [busy, qc]);

  const failed = (e: unknown) => toast({ tone: "error", message: errorText(e) });
  const download = useMutation({ mutationFn: () => api.downloadMadeCV(choices, user?.name || "My"), onError: failed });
  const save = useMutation({
    mutationFn: () => api.saveMadeCV(choices),
    onSuccess: async (cv) => {
      await Promise.all([qc.invalidateQueries({ queryKey: ["cvs"] }), qc.invalidateQueries({ queryKey: ["guide"] })]);
      toast({ tone: "success", message: `${cv.label} is in My CVs. You can check it for a job.` });
      nav("/me/cvs");
    },
    onError: failed,
  });

  return (
    <>
      <h2 className="text-title-md text-foreground">Choose your design</h2>
      <p className="mt-1 max-w-prose text-body text-muted-foreground">
        Pick a design and what to include. Want to change the words? Go back to any step: your choices here stay.
      </p>
      {busy && (
        <InlineAlert
          className="mt-4"
          title="We're still improving your wording"
          action={
            <Button size="sm" variant="secondary" onClick={() => onGo("wording")}>
              See how it&apos;s going
            </Button>
          }
        >
          This CV has your own words for now. The improved words come in when they&apos;re ready, so read them before you download it.
        </InlineAlert>
      )}
      <div className="mt-7 grid items-start gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] xl:gap-14">
        <div className={cn(seeing && "hidden lg:block")}>
          <Choices maker={maker} value={choices} onChange={choose} />
          <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 mt-8 lg:hidden">
            <Button size="lg" className="w-full shadow-raised" onClick={() => go(setSeeing, true)}>
              <Eye aria-hidden /> See my CV
            </Button>
          </div>
        </div>
        <section
          aria-label="Your CV"
          className={cn("lg:sticky lg:top-[calc(var(--bar-h)+1.5rem)] lg:block", !seeing && "hidden")}
        >
          <Button variant="ghost" className="-ml-3 mb-2 px-3 lg:hidden" onClick={() => go(setSeeing, false)}>
            <Pencil aria-hidden /> Change my choices
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <Button loading={save.isPending} disabled={download.isPending} onClick={() => save.mutate()}>
              Save to My CVs
            </Button>
            <Button variant="secondary" loading={download.isPending} disabled={save.isPending} onClick={() => download.mutate()}>
              <Download aria-hidden /> Download PDF
            </Button>
          </div>
          <p className="mb-2 mt-2 text-caption text-muted-foreground">Free, as often as you like. A saved CV stays as it is when your profile changes.</p>
          {/* Its own scrolling on wide screens, so the choices and the CV stay side by side. */}
          <div
            role="group"
            aria-label="CV pages"
            // It scrolls, so the arrow keys have to be able to reach it.
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
            className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:-mx-3 lg:max-h-[calc(100vh-var(--bar-h)-9.5rem)] lg:overflow-y-auto lg:px-3 lg:pb-4"
          >
            <CvPages choices={shown} waiting={shown !== choices} />
          </div>
        </section>
      </div>
    </>
  );
}

/** On phones the choices and the CV take turns, each from its top. */
function go(set: (seeing: boolean) => void, seeing: boolean) {
  set(seeing);
  window.scrollTo({ top: 0 });
}

/** The value once it has stopped changing, so ten quick presses make one CV. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}
