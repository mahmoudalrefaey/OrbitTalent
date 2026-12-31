import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ApiError, api } from "@/api/client";
import { homeFor, useAuth } from "@/context/auth";
import { supabase } from "@/lib/supabase";
import { InlineAlert } from "@/components/feedback";
import { LoadingScreen } from "@/components/loading-screen";

/** What the API says is wrong, such as another account that already uses this inbox. */
async function whyNot(): Promise<string> {
  const reason = await api.me().catch((e: unknown) => e);
  return reason instanceof ApiError && reason.status === 409
    ? reason.message
    : "We couldn't finish signing you in. Try signing in with your email and password.";
}

/** Landing page for the email confirmation link: Supabase reads the session from the URL. */
export default function AuthCallback() {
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
      if (!done) setError("This link has expired or was already used. Sign in, or sign up again for a new link.");
    }, 8000);
    return () => {
      sub.subscription.unsubscribe();
      window.clearTimeout(timer);
    };
  }, [nav, refresh, urlProblem]);

  if (!error) return <LoadingScreen label="Confirming your email…" />;
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="w-full max-w-md space-y-4">
        <InlineAlert tone="error" title="That link didn't work">
          {error}
        </InlineAlert>
        <Link to="/signin" className="text-label text-link hover:underline">
          Go to sign in
        </Link>
      </div>
    </main>
  );
}
