import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "@/api/client";
import { useAuth } from "@/context/auth";
import { InlineAlert } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";
import { checkEmailCode, sendEmailCode } from "@/lib/email-code";
import { errorText } from "@/lib/utils";

export const NO_WAY_BACK = "This can't be undone, and you can't join again with this email for 7 days.";

/** `children` says what will go. */
export function DeleteAccountCard({ children }: { children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Delete my account</CardTitle>
        <CardDescription>
          {children} {NO_WAY_BACK}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <DeleteAccount />
      </CardContent>
    </Card>
  );
}

/** Deletes the account after a code from the person's email. */
export function DeleteAccount() {
  const { user, leaveDeleted } = useAuth();
  const qc = useQueryClient();
  const email = user?.email ?? "";
  const [asked, setAsked] = useState(false);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [error, setError] = useState<{ title: string; text: string } | null>(null);
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState<"sending" | "deleting" | null>(null);
  // A code works once. Keep what it gave us, so a failed deletion can be tried again.
  const proof = useRef<string | null>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const wasAsked = useRef(false);

  useEffect(() => {
    if (asked) codeInput.current?.focus();
    else if (wasAsked.current) startButton.current?.focus();
    wasAsked.current = asked;
  }, [asked]);

  async function send() {
    const again = asked;
    setBusy("sending");
    setError(null);
    setCodeError(null);
    setResent(false);
    try {
      await sendEmailCode(email);
      proof.current = null;
      setCode("");
      setAsked(true);
      setResent(again);
    } catch (e) {
      setError({ title: "The code wasn't sent", text: errorText(e) });
    } finally {
      setBusy(null);
    }
  }

  function keep() {
    proof.current = null;
    setAsked(false);
    setCode("");
    setCodeError(null);
    setError(null);
    setResent(false);
  }

  async function remove(e: FormEvent) {
    e.preventDefault();
    const digits = code.replace(/\s/g, "");
    setError(null);
    setResent(false);
    setCodeError(null);
    if (!proof.current && !digits) {
      setCodeError("Enter the code from the email");
      codeInput.current?.focus();
      return;
    }
    setBusy("deleting");
    try {
      proof.current ??= await checkEmailCode(email, digits);
    } catch (err) {
      setCodeError(errorText(err));
      setBusy(null);
      return;
    }
    let rejoinFrom: string | null;
    try {
      rejoinFrom = await api.deleteAccount(proof.current);
    } catch (err) {
      // Too long since the code was entered: only a new one helps.
      if (err instanceof ApiError && err.status === 403) proof.current = null;
      setError({ title: "Your account wasn't deleted", text: errorText(err) });
      setBusy(null);
      return;
    }
    leaveDeleted(rejoinFrom);
    qc.clear();
  }

  return (
    <div className="space-y-4">
      {error && (
        <InlineAlert tone="error" title={error.title}>
          {error.text}
        </InlineAlert>
      )}
      {!asked ? (
        <div className="space-y-3">
          <p className="text-body text-muted-foreground">
            We&apos;ll email you a code first, to make sure it&apos;s you.
          </p>
          <Button ref={startButton} variant="danger" loading={busy === "sending"} onClick={send}>
            Delete my account
          </Button>
        </div>
      ) : (
        <form onSubmit={remove} noValidate className="space-y-4">
          <p className="text-body text-foreground">
            We emailed a code to <strong>{email}</strong>. Check your spam folder if it doesn&apos;t
            arrive in a few minutes.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="delete-code" className="block">
              Code from the email
            </Label>
            <Input
              ref={codeInput}
              id="delete-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              className="tabular max-w-[12rem]"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              aria-invalid={!!codeError}
              aria-describedby={codeError ? "delete-code-error" : undefined}
            />
            {codeError && (
              <p id="delete-code-error" role="alert" className="text-xs text-danger">
                {codeError}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="danger" loading={busy === "deleting"} disabled={busy !== null}>
              Delete everything
            </Button>
            <Button type="button" variant="secondary" onClick={keep} disabled={busy !== null}>
              Keep my account
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={send}
              loading={busy === "sending"}
              disabled={busy !== null}
            >
              Send a new code
            </Button>
          </div>
          <p role="status" className="text-caption text-muted-foreground empty:hidden">
            {resent ? "We sent a new code. The old one no longer works." : ""}
          </p>
        </form>
      )}
    </div>
  );
}
