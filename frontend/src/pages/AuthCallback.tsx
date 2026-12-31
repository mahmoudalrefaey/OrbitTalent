import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ApiError, api } from "@/api/client";
import { homeFor, useAuth } from "@/context/auth";
import { supabase } from "@/lib/supabase";
import { errorText } from "@/lib/utils";
import { AuthShell } from "@/components/auth-shell";
import { InlineAlert } from "@/components/feedback";
import { LoadingScreen } from "@/components/loading-screen";
import { Button } from "@/components/ui/button";

const USED_UP = "It has expired or was already used. Links work once, for 15 minutes.";

/** What the API says is wrong, such as another account that already uses this inbox. */
async function whyNot(): Promise<string> {
  const reason = await api.me().catch((e: unknown) => e);
  return reason instanceof ApiError && reason.status === 409
    ? reason.message
    : "We couldn't finish signing you in. Try signing in with your email and password.";
}

/** Where the link in the confirmation email leads. */
export default function AuthCallback() {
  const [token] = useState(() => new URLSearchParams(window.location.search).get("token_hash"));
  return token ? <ConfirmEmail token={token} /> : <OlderLink />;
}

/** Opening the link confirms nothing yet, the button does: some mail services open every link to
 *  check it, and that would use it up. */
function ConfirmEmail({ token }: { token: string }) {
  const { user, confirmEmail } = useAuth();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [usedUp, setUsedUp] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const u = await confirmEmail(token);
      if (u) return nav(homeFor(u), { replace: true });
      setError(await whyNot());
    } catch (err) {
      if ((err as { code?: string }).code !== "otp_expired") setError(errorText(err));
      // They opened the same link again, on the device they already joined on.
      else if (user) return nav(homeFor(user), { replace: true });
      else setUsedUp(true);
    }
    setBusy(false);
  }

  if (usedUp) return <Failed reason={USED_UP} />;
  return (
    <AuthShell title="Confirm your email" description="Then choose a password, and you're in.">
      <div className="space-y-5">
        {error && <InlineAlert tone="error" title="That didn't work">{error}</InlineAlert>}
        <Button size="lg" className="w-full" onClick={confirm} loading={busy}>
          Confirm my email
        </Button>
        {error && (
          <Link to="/signin" className="inline-block text-sm font-medium text-link underline-offset-4 hover:underline">
            Go to sign in
          </Link>
        )}
      </div>
    </AuthShell>
  );
}

function Failed({ reason }: { reason: string }) {
  return (
    <AuthShell title="That link didn't work">
      <div className="space-y-4">
        <InlineAlert tone="error" title="This link can't be used">
          {reason}
        </InlineAlert>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Link to="/forgot-password" className="font-medium text-link underline-offset-4 hover:underline">
            Send me a new link
          </Link>
          <Link to="/signin" className="font-medium text-link underline-offset-4 hover:underline">
            Go to sign in
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}

/** Links from emails sent before 2027 go to Supabase first, which sends people here signed in. */
function OlderLink() {
  const { refresh } = useAuth();
  const nav = useNavigate();
  // Supabase reports a bad or expired link in the URL itself.
  const [urlProblem] = useState(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    return hash.get("error_description") || query.get("error_description") || "";
  });
  const [failure, setError] = useState("");
  const error = urlProblem || failure;

  useEffect(() => {
    if (urlProblem) return;
    let done = false;
    const finish = async () => {
      if (done) return;
      done = true;
      const u = await refresh();
      if (u) nav(u.account_type === "hr" ? "/onboarding" : homeFor(u), { replace: true });
      else setError(await whyNot());
    };
    supabase.auth.getSession().then(({ data }) => data.session && finish());
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) setTimeout(finish, 0);
    });
    const timer = window.setTimeout(() => {
      if (!done) setError(USED_UP);
    }, 8000);
    return () => {
      sub.subscription.unsubscribe();
      window.clearTimeout(timer);
    };
  }, [nav, refresh, urlProblem]);

  return error ? <Failed reason={error} /> : <LoadingScreen label="Confirming your email…" />;
}
