import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { Eye, EyeOff, Lock } from "lucide-react";
import { homeFor, useAuth } from "@/context/auth";
import { supabase } from "@/lib/supabase";
import { AuthShell } from "@/components/auth-shell";
import { InlineAlert } from "@/components/feedback";
import { LoadingScreen } from "@/components/loading-screen";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";

const MIN_LENGTH = 8;

/** Step 2 of a password reset: the emailed link signs the person in here to pick a new password. */
export default function ResetPassword() {
  const { setNewPassword, refresh } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  // Supabase reports a bad or expired link in the URL itself.
  const [urlProblem] = useState(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    return hash.get("error_description") || query.get("error_description") || "";
  });
  const [ready, setReady] = useState(false);
  const [expired, setExpired] = useState(false);

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The reset link arrives as a session in the URL; wait for supabase-js to pick it up.
  useEffect(() => {
    if (urlProblem) return;
    let found = false;
    const accept = () => {
      found = true;
      setReady(true);
    };
    supabase.auth.getSession().then(({ data }) => data.session && accept());
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN")) accept();
    });
    const timer = window.setTimeout(() => !found && setExpired(true), 8000);
    return () => {
      sub.subscription.unsubscribe();
      window.clearTimeout(timer);
    };
  }, [urlProblem]);

  const passwordError = !password
    ? "Choose a new password"
    : password.length < MIN_LENGTH
      ? `Use at least ${MIN_LENGTH} characters`
      : null;
  const confirmError = confirm !== password ? "The two passwords don't match" : null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (passwordError || confirmError) return;
    setSaving(true);
    try {
      await setNewPassword(password);
      const u = await refresh();
      toast({ tone: "success", message: "Your password has been changed." });
      nav(homeFor(u), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't change your password. Try again.");
    } finally {
      setSaving(false);
    }
  }

  if (urlProblem || expired) {
    return (
      <AuthShell title="That link didn't work">
        <div className="space-y-4">
          <InlineAlert tone="error" title="This reset link can't be used">
            {urlProblem || "It has expired or was already used."} Reset links work once, for 15 minutes.
          </InlineAlert>
          <Link to="/forgot-password" className="text-sm font-medium text-link underline-offset-4 hover:underline">
            Send a new reset link
          </Link>
        </div>
      </AuthShell>
    );
  }

  if (!ready) return <LoadingScreen label="Opening your reset link…" />;

  const showPasswordError = submitted && passwordError;
  const showConfirmError = submitted && !passwordError && confirmError;

  return (
    <AuthShell title="Choose a new password" description="You'll use it the next time you sign in.">
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {error && <InlineAlert tone="error" title="Your password wasn't changed">{error}</InlineAlert>}
        <div className="space-y-1.5">
          <Label htmlFor="new-password">New password</Label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="new-password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              className="px-9"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!showPasswordError}
              aria-describedby="new-password-help"
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? "Hide password" : "Show password"}
              className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <p id="new-password-help" className={showPasswordError ? "text-xs text-danger" : "text-xs text-muted-foreground"}>
            {showPasswordError || `At least ${MIN_LENGTH} characters.`}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm-password">Type it again</Label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="confirm-password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              className="pl-9"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              aria-invalid={!!showConfirmError}
              aria-describedby={showConfirmError ? "confirm-error" : undefined}
            />
          </div>
          {showConfirmError && (
            <p id="confirm-error" className="text-xs text-danger">
              {confirmError}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" className="w-full" loading={saving}>
          Save new password
        </Button>
      </form>
    </AuthShell>
  );
}
