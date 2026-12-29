import { useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { Briefcase, Search } from "lucide-react";
import type { AccountType } from "@/api/client";
import { homeFor, useAuth } from "@/context/auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CvConsent, PrivacyFooter } from "@/components/cv-consent";
import { InlineAlert } from "@/components/feedback";
import { LoadingScreen } from "@/components/loading-screen";
import { Logo } from "@/components/logo";
import { choiceOf } from "@/lib/privacy";
import { errorText } from "@/lib/utils";

/** For people who signed in without choosing an account type: new people using Google on the
 *  sign-in page, and older accounts. */
export default function Welcome() {
  const { user, loading, chooseAccountType } = useAuth();
  const nav = useNavigate();
  const [busy, setBusy] = useState<AccountType | null>(null);
  const [error, setError] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [agreementMissing, setAgreementMissing] = useState(false);
  const agreeRef = useRef<HTMLInputElement>(null);

  if (loading) return <LoadingScreen label="Checking your session…" />;
  if (!user) return <Navigate to="/signin" replace />;
  // While a choice is being saved, choose() decides where to go next.
  if (!user.needs_account_type && !busy) return <Navigate to={homeFor(user)} replace />;

  // People who came with Google agreed when they signed in with it.
  const mustAgree = !user.google_only;

  async function choose(t: AccountType) {
    if (t === "candidate" && mustAgree && !agreed) {
      setAgreementMissing(true);
      agreeRef.current?.focus();
      return;
    }
    setBusy(t);
    setError("");
    try {
      const u = await chooseAccountType(choiceOf(t));
      nav(t === "hr" ? "/onboarding" : homeFor(u), { replace: true });
    } catch (e) {
      setError(errorText(e));
      setBusy(null);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 bg-background px-6 py-12">
      <Logo variant="full" height={32} />
      <div className="w-full max-w-xl space-y-6 text-center">
        <h1 className="text-title-lg text-foreground">What brings you to Orbit Talent?</h1>
        <p className="text-body text-muted-foreground">
          Choose once; it decides which part of Orbit Talent you use. You can't switch later.
        </p>
        {error && (
          <InlineAlert tone="error" title="That didn't save">
            {error}
          </InlineAlert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              { t: "hr", icon: Briefcase, title: "I'm hiring", go: "Continue as a hiring team", body: "Set up roles, screen CVs and move people forward." },
              { t: "candidate", icon: Search, title: "I'm job hunting", go: "Continue as a job hunter", body: "Check your CV against jobs and tailor it." },
            ] as const
          ).map((o) => (
            <Card key={o.t} className="flex flex-col items-start gap-3 p-5 text-left">
              <o.icon className="h-6 w-6 text-primary" aria-hidden />
              <h2 className="text-title-sm text-foreground">{o.title}</h2>
              <p className="text-body text-muted-foreground">{o.body}</p>
              {/* The box sits just above its button. */}
              <div className="mt-auto">
                {o.t === "candidate" && mustAgree && (
                  <CvConsent ref={agreeRef} checked={agreed} onChange={setAgreed} problem={agreementMissing ? "Tick this box to continue." : null} />
                )}
              </div>
              <Button
                onClick={() => choose(o.t)}
                aria-label={o.go}
                loading={busy === o.t}
                disabled={busy !== null}
              >
                Continue
              </Button>
            </Card>
          ))}
        </div>
        <PrivacyFooter />
      </div>
    </main>
  );
}
