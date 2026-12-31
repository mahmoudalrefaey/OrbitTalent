import { useEffect, useState } from "react";
import { useAuth } from "@/context/auth";
import { Button } from "@/components/ui/button";

const COOLDOWN_S = 60;

/** "Resend the email" for an account whose confirmation link expired or never arrived. */
export function ResendConfirmation({ email }: { email: string }) {
  const { resendConfirmation } = useAuth();
  const [sending, setSending] = useState(false);
  const [wait, setWait] = useState(0);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function resend() {
    setSending(true);
    setNote(null);
    try {
      await resendConfirmation(email);
      setNote({ ok: true, text: `We sent a new link to ${email}. Links work for 15 minutes.` });
      setWait(COOLDOWN_S);
    } catch (err) {
      setNote({
        ok: false,
        text: err instanceof Error ? err.message : "We couldn't send the email. Try again.",
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={resend}
        loading={sending}
        disabled={sending || wait > 0}
      >
        {wait > 0 ? `Resend the email (${wait}s)` : "Resend the email"}
      </Button>
      {note && (
        <p role="status" className={note.ok ? "text-sm text-muted-foreground" : "text-sm text-danger"}>
          {note.text}
        </p>
      )}
      <LocalInboxHint />
    </div>
  );
}

/** The local Supabase never delivers email: it keeps every message in a test inbox. */
function localInboxUrl(): string | null {
  if (!import.meta.env.DEV) return null;
  try {
    const u = new URL(import.meta.env.VITE_SUPABASE_URL);
    if (!["127.0.0.1", "localhost"].includes(u.hostname)) return null;
    return `${u.protocol}//${u.hostname}:${Number(u.port) + 3}`; // local_smtp.port in supabase/config.jsonc
  } catch {
    return null;
  }
}

export function LocalInboxHint() {
  const url = localInboxUrl();
  if (!url) return null;
  return (
    <p className="rounded-md border border-dashed border-input px-3 py-2 text-xs text-muted-foreground">
      Local development: emails don't leave this computer. Open them in the test inbox at{" "}
      <a href={url} target="_blank" rel="noreferrer" className="font-medium text-link underline">
        {url}
      </a>
      .
    </p>
  );
}
