import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useAuth } from "@/context/auth";
import { supabase } from "@/lib/supabase";
import { InlineAlert } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Sign-in details: change the email address or reset the password, for people who have one. */
export function SignInDetailsCard() {
  const { user } = useAuth();
  if (!user?.google_only) return <EmailDetails />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign-in details</CardTitle>
        <CardDescription>
          You sign in with Google, as <strong className="text-foreground">{user.email}</strong>.
          Your password is with Google, so there&apos;s nothing to change here.
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

function EmailDetails() {
  const { user, changeEmail } = useAuth();
  const current = user?.email ?? "";
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // An address waiting for its confirmation links, from this session or an earlier one.
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active && data.user?.new_email) setPending(data.user.new_email);
    });
    return () => {
      active = false;
    };
  }, []);

  const next = email.trim();
  const emailError = !next
    ? "Enter the new email address"
    : !EMAIL_RE.test(next)
      ? "Enter a valid email address"
      : next.toLowerCase() === current.toLowerCase()
        ? "That's already your email"
        : null;
  const showEmailError = submitted && emailError;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (emailError) return;
    setSaving(true);
    try {
      await changeEmail(next);
      setPending(next);
      setEmail("");
      setSubmitted(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't start the change. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign-in details</CardTitle>
        <CardDescription>
          You sign in with <strong className="text-foreground">{current}</strong>.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {pending && (
          <InlineAlert tone="info" title={`Waiting to confirm ${pending}`}>
            We emailed a confirmation link to {pending} and another to {current}. Open both, and
            your email will change. Until then, keep signing in with {current}.
          </InlineAlert>
        )}
        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="new-email" className="block">
              New email address
            </Label>
            <Input
              id="new-email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              className="max-w-sm"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!showEmailError}
              aria-describedby={showEmailError ? "new-email-error" : undefined}
            />
            {showEmailError && (
              <p id="new-email-error" className="text-xs text-danger">
                {emailError}
              </p>
            )}
          </div>
          {error && (
            <InlineAlert tone="error" title="Your email wasn't changed">
              {error}
            </InlineAlert>
          )}
          <Button type="submit" variant="secondary" loading={saving}>
            Change email
          </Button>
        </form>
        <div className="border-t border-border pt-4 text-sm text-muted-foreground">
          Want a new password?{" "}
          <Link
            to="/forgot-password"
            state={{ email: current }}
            className="font-medium text-link underline-offset-4 hover:underline"
          >
            Reset it by email
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
