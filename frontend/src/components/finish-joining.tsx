import { useRef, useState, type FormEvent } from "react";
import type { AccountType } from "@/api/client";
import type { JoinDetails, User } from "@/context/auth";
import { AuthShell } from "@/components/auth-shell";
import { CvConsent, PrivacyFooter } from "@/components/cv-consent";
import { InlineAlert } from "@/components/feedback";
import { Field } from "@/components/field";
import { NewPassword, PASSWORD_MIN } from "@/components/new-password";
import { SideChoice } from "@/components/side-choice";
import { Button } from "@/components/ui/button";
import { DETAIL_MAX, tidy } from "@/lib/details";

interface Props {
  user: User;
  busy: boolean;
  /** Why saving didn't work. */
  error: string;
  onDone: (side: AccountType, details: JoinDetails) => void;
}

/** The last step for people who join by email. Nothing here was asked before they opened the
 *  link: until then, anyone could have typed their address. */
export function FinishJoining({ user, busy, error, onDone }: Props) {
  const [side, setSide] = useState<AccountType>(user.picked_side ?? "candidate");
  // A name that came with the sign-up may be someone else's idea of theirs.
  const [name, setName] = useState(user.needs_password ? "" : user.name);
  const [password, setPassword] = useState("");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const agreeRef = useRef<HTMLInputElement>(null);

  const nameProblem = tidy(name) ? null : "Enter your name";
  const passwordProblem = !user.needs_password || password.length >= PASSWORD_MIN ? null : `Use at least ${PASSWORD_MIN} characters`;
  const mustAgree = side === "candidate" && !agreed;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (nameProblem) return document.getElementById("name")?.focus();
    if (passwordProblem) return document.getElementById("password")?.focus();
    if (mustAgree) return agreeRef.current?.focus();
    onDone(side, {
      name: tidy(name),
      password: user.needs_password ? password : undefined,
      company: tidy(company),
      job_title: tidy(role),
    });
  }

  return (
    <AuthShell
      title="Finish your account"
      description={
        <>
          You&apos;ll sign in with <strong className="font-medium text-foreground">{user.email}</strong>.
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {error && <InlineAlert tone="error" title="Your account isn't ready yet">{error}</InlineAlert>}
        <div>
          <SideChoice value={side} onChange={setSide} />
          <p className="mt-1.5 text-xs text-muted-foreground">You can&apos;t switch later.</p>
        </div>
        <Field id="name" label="Name" autoComplete="name" maxLength={DETAIL_MAX} value={name} onChange={setName} error={submitted ? nameProblem : null} />
        {user.needs_password && <NewPassword value={password} onChange={setPassword} problem={submitted ? passwordProblem : null} />}
        {side === "hr" ? (
          <>
            <Field id="company" label="Company (optional)" autoComplete="organization" maxLength={DETAIL_MAX} value={company} onChange={setCompany} />
            <Field id="role" label="Your role (optional)" autoComplete="organization-title" placeholder="Recruiter, Hiring Manager…" maxLength={DETAIL_MAX} value={role} onChange={setRole} />
          </>
        ) : (
          <CvConsent ref={agreeRef} checked={agreed} onChange={setAgreed} problem={submitted ? "Tick this box to continue." : null} />
        )}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Create account
        </Button>
      </form>
      {side === "hr" && <PrivacyFooter />}
    </AuthShell>
  );
}
