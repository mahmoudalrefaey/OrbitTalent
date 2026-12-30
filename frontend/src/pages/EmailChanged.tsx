import { useEffect, useState } from "react";
import { Link } from "react-router";
import { homeFor, useAuth, type User } from "@/context/auth";
import { supabase } from "@/lib/supabase";
import { AuthShell } from "@/components/auth-shell";
import { InlineAlert } from "@/components/feedback";
import { LoadingScreen } from "@/components/loading-screen";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Outcome =
  | { kind: "waiting" }
  | { kind: "half" }
  | { kind: "done"; user: User }
  | { kind: "unknown" }
  | { kind: "error"; text: string };

/**
 * Where the email-change confirmation links land. With secure email change, Supabase emails both
 * the current and the new address: the first link clicked only reports progress (a `message` in
 * the URL), and the second completes the change and signs the person in with the new address.
 */
export default function EmailChanged() {
  const { refresh } = useAuth();
  const [outcome, setOutcome] = useState<Outcome>(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    const problem = hash.get("error_description") || query.get("error_description");
    if (problem) return { kind: "error", text: problem };
    if (hash.get("message") || query.get("message")) return { kind: "half" };
    return { kind: "waiting" };
  });

  useEffect(() => {
    if (outcome.kind !== "waiting") return;
    let done = false;
    const finish = async () => {
      if (done) return;
      done = true;
      const u = await refresh();
      setOutcome(u ? { kind: "done", user: u } : { kind: "unknown" });
    };
    supabase.auth.getSession().then(({ data }) => data.session && finish());
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "SIGNED_IN" || event === "USER_UPDATED")) setTimeout(finish, 0);
    });
    const timer = window.setTimeout(() => {
      if (!done) {
        done = true;
        setOutcome({ kind: "unknown" });
      }
    }, 8000);
    return () => {
      sub.subscription.unsubscribe();
      window.clearTimeout(timer);
    };
  }, [outcome.kind, refresh]);

  if (outcome.kind === "waiting") return <LoadingScreen label="Confirming your new email…" />;

  if (outcome.kind === "half") {
    return (
      <AuthShell title="One more step">
        <InlineAlert tone="info" title="This address is confirmed">
          For your security, we emailed both your current and your new address. Open the link in
          the other email too, and your email will change.
        </InlineAlert>
      </AuthShell>
    );
  }

  if (outcome.kind === "done") {
    return (
      <AuthShell title="Your email has changed">
        <div className="space-y-6">
          <InlineAlert tone="success" title="All set">
            From now on, sign in with <strong>{outcome.user.email}</strong>.
          </InlineAlert>
          <Link to={homeFor(outcome.user)} className={cn(buttonVariants({ size: "lg" }), "w-full")}>
            Continue
          </Link>
        </div>
      </AuthShell>
    );
  }

  if (outcome.kind === "unknown") {
    return (
      <AuthShell title="Email change confirmed">
        <div className="space-y-4">
          <InlineAlert tone="info" title="Sign in to check">
            If you've opened the links sent to both addresses, your email has changed: sign in with
            the new one.
          </InlineAlert>
          <Link to="/signin" className="text-sm font-medium text-link underline-offset-4 hover:underline">
            Go to sign in
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="That link didn't work">
      <div className="space-y-4">
        <InlineAlert tone="error" title="Your email wasn't changed">
          {outcome.text} Start the change again in Settings, under Account.
        </InlineAlert>
        <Link to="/signin" className="text-sm font-medium text-link underline-offset-4 hover:underline">
          Go to sign in
        </Link>
      </div>
    </AuthShell>
  );
}
