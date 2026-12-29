import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useAuth } from "@/context/auth";
import { Field } from "@/components/field";
import { InlineAlert } from "@/components/feedback";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";

export const MIN_PASSWORD = 8;

/** Changes the password for someone who knows the current one. */
export function ChangePassword() {
  const { user, changePassword } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [show, setShow] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentError = !current ? "Enter your current password" : null;
  const nextError = !next
    ? "Choose a new password"
    : next.length < MIN_PASSWORD
      ? `Use at least ${MIN_PASSWORD} characters`
      : null;
  const type = show ? "text" : "password";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (currentError || nextError) return;
    setSaving(true);
    try {
      const { othersSignedOut } = await changePassword(current, next);
      setCurrent("");
      setNext("");
      setShow(false);
      setSubmitted(false);
      toast(
        othersSignedOut
          ? { tone: "success", message: "Your password is changed. Other devices are signed out." }
          : { tone: "info", message: "Your password is changed, but other devices may still be signed in. Use Sign out everywhere." }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Try again in a moment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {/* Tells password managers which account this is. */}
      <input type="text" autoComplete="username" value={user?.email ?? ""} readOnly hidden />
      <div className="max-w-sm space-y-4">
        <Field
          id="current-password"
          label="Current password"
          type={type}
          autoComplete="current-password"
          value={current}
          onChange={setCurrent}
          error={submitted ? currentError : null}
        />
        <Field
          id="new-password"
          label="New password"
          type={type}
          autoComplete="new-password"
          value={next}
          onChange={setNext}
          error={submitted ? nextError : null}
          hint={`At least ${MIN_PASSWORD} characters`}
        />
        <label className="flex w-fit cursor-pointer items-center gap-2 text-body text-foreground">
          <input
            type="checkbox"
            className="h-4 w-4 accent-primary-strong"
            checked={show}
            onChange={(e) => setShow(e.target.checked)}
          />
          Show passwords
        </label>
      </div>
      {error && (
        <InlineAlert tone="error" title="Your password wasn't changed">
          {error}
        </InlineAlert>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" variant="secondary" loading={saving}>
          Change password
        </Button>
        <Link
          to="/forgot-password"
          state={{ email: user?.email }}
          className="text-sm font-medium text-link underline-offset-4 hover:underline"
        >
          Forgot it? Reset it by email
        </Link>
      </div>
    </form>
  );
}
