import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { ArrowLeft, ArrowRight, Lock, LogOut } from "lucide-react";
import { api, type CandidateProfile } from "@/api/client";
import { PrivacyLink } from "@/components/cv-consent";
import { DeleteAccountCard } from "@/components/delete-account";
import { Field } from "@/components/field";
import { InlineAlert } from "@/components/feedback";
import { LoadingScreen } from "@/components/loading-screen";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { RadioCards } from "@/components/ui/choice";
import { Label } from "@/components/ui/misc";
import { Select } from "@/components/ui/select";
import { useAuth } from "@/context/auth";
import { typedPhone, withCode } from "@/lib/dial-codes";
import { usePageMeta } from "@/lib/page-meta";
import { firstName } from "@/lib/people";
import { useHeadingFocus } from "@/lib/use-focus";
import { errorText } from "@/lib/utils";
import { BirthDate } from "./profile/birth-date";
import { ageOf } from "./profile/dates";
import * as M from "./profile/model";
import { useProfile } from "./profile/use-profile";
import { STAGES, answersOf, firstOpen, plainDigits, problemsIn, toSend, type Answers, type Key } from "./start/answers";
import { ProfileCard } from "./start/profile-card";

/** Step 2 of joining. RequireAuth sends every job seeker here until it's finished. */
export default function Start() {
  usePageMeta("About you · Orbit Talent", "The last step of joining Orbit Talent.");
  const { profile, isError, refetch } = useProfile();
  if (profile) return <Questions profile={profile} />;
  if (!isError) return <LoadingScreen label="Getting your profile ready…" />;
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4">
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
      <Ways />
    </main>
  );
}

function Questions({ profile }: { profile: CandidateProfile }) {
  const { user, updateMe } = useAuth();
  const qc = useQueryClient();
  const [a, setAnswers] = useState<Answers>(() => answersOf(profile));
  const [stage, setStage] = useState(() => firstOpen(answersOf(profile)));
  const [view, setView] = useState<"questions" | "young" | "leave">("questions");
  const [bad, setBad] = useState<Partial<Record<Key, string>>>({});
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const h1 = useHeadingFocus(`${view}${stage}`);
  const id = useId();
  const { title, about } = STAGES[stage];
  const last = stage === STAGES.length - 1;
  const name = user?.name ?? "";

  function set<K extends Key>(key: K, value: Answers[K]) {
    const next = { ...a, [key]: value };
    if (key === "country") next.phone = withCode(value, a.phone);
    setAnswers(next);
    // A message goes away as soon as the answer is right.
    if (bad[key]) setBad({ ...bad, [key]: problemsIn(stage, next)[key] });
  }
  function goTo(next: number) {
    setBad({});
    setFailed("");
    setStage(next);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = problemsIn(stage, a);
    setBad(found);
    setFailed("");
    if (Object.keys(found).length) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-invalid=true]")?.focus());
      return;
    }
    if (stage === 0 && (ageOf(a.birth) ?? 0) < 18) return setView("young");
    setBusy(true);
    try {
      const me = await api.saveAboutYou({ ...toSend(stage, a), finish: last });
      if (!last) return goTo(stage + 1);
      await qc.invalidateQueries({ queryKey: ["my-profile"], refetchType: "none" });
      updateMe(me); // finished: RequireAuth opens the welcome
    } catch (err) {
      setFailed(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const country = (key: "nationality" | "country", label: string) => {
    const value = a[key];
    const options = value && !M.COUNTRIES.includes(value) ? [value, ...M.COUNTRIES] : M.COUNTRIES;
    return (
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-${key}`}>{label}</Label>
        <Select
          id={`${id}-${key}`}
          className="w-full"
          value={value}
          aria-invalid={!!bad[key]}
          aria-describedby={bad[key] ? `${id}-${key}-help` : undefined}
          onChange={(e) => set(key, e.target.value)}
        >
          <option value="">Choose a country</option>
          {options.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        {bad[key] && (
          <p id={`${id}-${key}-help`} role="alert" className="text-xs text-danger">
            {bad[key]}
          </p>
        )}
      </div>
    );
  };

  const parts: ReactNode[] = [
    <>
      <BirthDate value={a.birth} error={bad.birth} onChange={(v) => set("birth", v)} />
      <RadioCards label="Gender" options={M.GENDERS} value={a.gender} error={bad.gender} onChange={(v) => set("gender", v)} />
      {country("nationality", "Nationality")}
    </>,
    <>
      {country("country", "Country you live in now")}
      <Field id={`${id}-city`} label="City" autoComplete="address-level2" maxLength={200} value={a.city} error={bad.city} onChange={(v) => set("city", v)} />
      <Field
        id={`${id}-phone`}
        label="Phone"
        type="tel"
        autoComplete="tel"
        maxLength={40}
        placeholder="+20 100 000 0000"
        value={a.phone}
        error={bad.phone}
        onChange={(v) => set("phone", typedPhone(a.phone, plainDigits(v)))}
        onFocus={(e) => {
          // Start typing after the country's code.
          const box = e.currentTarget;
          requestAnimationFrame(() => box.setSelectionRange(box.value.length, box.value.length));
        }}
      />
    </>,
    <>
      {a.gender === "male" && (
        <RadioCards
          label="Military service"
          optional
          wide
          options={M.MILITARY}
          notes={M.MILITARY_NOTES}
          hint="Many employers in Egypt ask this before an interview."
          value={a.military}
          onChange={(v) => set("military", v)}
        />
      )}
      <RadioCards label="Marital status" optional options={M.MARITAL_ANSWERS} value={a.marital} onChange={(v) => set("marital", v)} />
    </>,
  ];

  return (
    <div className="flex min-h-screen flex-col bg-background lg:flex-row">
      <ProfileCard name={name} answers={a} stage={stage} />
      <div className="flex flex-1 flex-col lg:w-1/2">
        <header className="flex h-16 items-center justify-end gap-1 px-4 sm:px-6">
          <ThemeToggle />
          <Ways />
        </header>
        <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 pb-16 pt-2 sm:px-6">
          {view === "young" ? (
            <div className="come-in space-y-5">
              <h1 ref={h1} tabIndex={-1} className="text-title-lg text-foreground focus:outline-none">
                Come back when you&apos;re 18
              </h1>
              <p className="text-body-lg text-copy">
                Orbit Talent is for people aged 18 or older, so we can&apos;t open your account yet. We didn&apos;t save your
                birth date. You can delete your account here.
              </p>
              <Button variant="secondary" onClick={() => setView("questions")}>
                I chose the wrong date
              </Button>
              <Delete />
            </div>
          ) : view === "leave" ? (
            <div className="come-in space-y-5">
              <h1 ref={h1} tabIndex={-1} className="text-title-lg text-foreground focus:outline-none">
                Leaving Orbit Talent?
              </h1>
              <Button variant="ghost" className="-ml-3 px-3" onClick={() => setView("questions")}>
                <ArrowLeft aria-hidden /> Back to the questions
              </Button>
              <Delete />
            </div>
          ) : (
            <>
              <form ref={form} key={stage} onSubmit={(e) => void submit(e)} noValidate className="come-in space-y-6">
                <div>
                  <p className="mb-3 text-label text-muted-foreground">
                    Step 2 of 2, part {stage + 1} of {STAGES.length}
                  </p>
                  <h1 ref={h1} tabIndex={-1} className="text-title-lg text-foreground focus:outline-none">
                    {title(name ? firstName(name) : "")}
                  </h1>
                  <p className="mt-1.5 text-body-lg text-copy">{about}</p>
                </div>
                {parts[stage]}
                <div className="flex gap-2.5 text-caption text-muted-foreground">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <p>
                    Some employers ask for this. It&apos;s saved in your profile, only you see it until you choose to show it, and
                    it never reaches the AI or changes a score. By continuing, you agree to the{" "}
                    <PrivacyLink>privacy policy</PrivacyLink>.
                  </p>
                </div>
                {failed && (
                  <InlineAlert tone="error" title="That didn't save">
                    {failed}
                  </InlineAlert>
                )}
                <div className="flex items-center gap-2 pt-1">
                  {stage > 0 && (
                    <Button type="button" variant="ghost" size="lg" className="-ml-3 px-4" disabled={busy} onClick={() => goTo(stage - 1)}>
                      <ArrowLeft aria-hidden /> Back
                    </Button>
                  )}
                  <Button type="submit" size="lg" className="ml-auto min-w-40" loading={busy}>
                    {last ? "Finish" : "Continue"} <ArrowRight aria-hidden />
                  </Button>
                </div>
              </form>
              <p className="mt-8">
                <button
                  type="button"
                  className="min-h-11 text-caption text-muted-foreground underline underline-offset-4 hover:text-foreground"
                  onClick={() => setView("leave")}
                >
                  Delete my account
                </button>
              </p>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

const Delete = () => <DeleteAccountCard>This deletes your account and everything saved in it.</DeleteAccountCard>;

function Ways() {
  const { logout } = useAuth();
  return (
    <div className="flex items-center gap-1">
      {/* In a new tab, so the answers on this screen aren't lost. */}
      <Link to="/help" target="_blank" className={buttonVariants({ variant: "ghost" })}>
        Help<span className="sr-only"> (opens in a new tab)</span>
      </Link>
      <Button variant="ghost" onClick={() => void logout()}>
        <LogOut aria-hidden /> Sign out
      </Button>
    </div>
  );
}
