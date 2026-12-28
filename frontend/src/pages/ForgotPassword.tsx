import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import { Mail } from "lucide-react";
import { useAuth } from "@/context/auth";
import { AuthShell } from "@/components/auth-shell";
import { InlineAlert } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Step 1 of a password reset: ask for the address and email a reset link. */
export default function ForgotPassword() {
  const { requestPasswordReset } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState((location.state as { email?: string } | null)?.email ?? "");
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const emailError = !email.trim()
    ? "Email is required"
    : !EMAIL_RE.test(email.trim())
      ? "Enter a valid email address"
      : null;
  const showEmailError = submitted && emailError;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (emailError) return;
    setSending(true);
    try {
      await requestPasswordReset(email.trim());
      setSentTo(email.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't send the email. Try again.");
    } finally {
      setSending(false);
    }
  }

  if (sentTo) {
    return (
      <AuthShell title="Check your email">
        <div className="space-y-6">
          <InlineAlert tone="success" title="Reset link sent">
            If there's an Orbit Talent account for <strong>{sentTo}</strong>, we've sent it a link to
            choose a new password. The link works for one hour. Check your spam folder if it
            doesn't arrive in a few minutes.
          </InlineAlert>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Link to="/signin" className="font-medium text-link underline-offset-4 hover:underline">
              Back to sign in
            </Link>
            <button
              type="button"
              onClick={() => setSentTo(null)}
              className="font-medium text-link underline-offset-4 hover:underline"
            >
              Use a different email
            </button>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Reset your password"
      description="Enter the email you sign in with, and we'll send you a link to choose a new password."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {error && <InlineAlert tone="error" title="The email wasn't sent">{error}</InlineAlert>}
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              className="pl-9"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!showEmailError}
              aria-describedby={showEmailError ? "email-error" : undefined}
            />
          </div>
          {showEmailError && (
            <p id="email-error" className="text-xs text-danger">
              {emailError}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" className="w-full" loading={sending}>
          Send reset link
        </Button>
      </form>
      <p className="mt-8 text-center text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link to="/signin" className="font-medium text-primary underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
