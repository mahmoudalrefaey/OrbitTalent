import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api } from "@/api/client";
import { useAuth } from "@/context/auth";
import { Field } from "@/components/field";
import { InlineAlert } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";
import type { FormText } from "./text";

const EMAIL_RE = /^[^\s@,;:<>()]+@[^\s@,;:<>()]+\.[^\s@,;:<>().]+$/;
type State = "writing" | "sending" | "sent" | "failed" | "full";

/** Reaches us by email. Nothing is saved, and nobody gets a copy. */
export function ContactForm({ text: t }: { text: FormText }) {
  const { user } = useAuth();
  // Signed in, their address is filled in until they type another.
  const [typed, setTyped] = useState<string | null>(null);
  const email = (typed ?? user?.email ?? "").trim();
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [tried, setTried] = useState(false);
  const [state, setState] = useState<State>("writing");
  const form = useRef<HTMLFormElement>(null);
  const done = useRef<HTMLHeadingElement>(null);

  const bad = {
    email: !email ? t.noEmail : EMAIL_RE.test(email) ? null : t.badEmail,
    subject: subject.trim() ? null : t.noSubject,
    message: message.trim() ? null : t.noMessage,
  };

  useEffect(() => {
    if (state === "sent") done.current?.focus();
  }, [state]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (state === "sending") return;
    setTried(true);
    if (bad.email || bad.subject || bad.message) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    setState("sending");
    try {
      await api.contact({ email, subject: subject.trim(), message: message.trim(), website }, !!user);
      setSubject("");
      setMessage("");
      setTried(false);
      setState("sent");
    } catch (err) {
      setState(err instanceof ApiError && err.status === 429 ? "full" : "failed");
    }
  }

  if (state === "sent") {
    return (
      <div className="space-y-4">
        <h3 ref={done} tabIndex={-1} className="font-sans text-title-sm text-foreground focus:outline-none">{t.sent}</h3>
        <p className="text-body-lg text-copy">
          {t.answerTo} <bdi className="font-semibold [overflow-wrap:anywhere]">{email}</bdi> {t.soon}.
        </p>
        <Button variant="secondary" onClick={() => setState("writing")}>{t.another}</Button>
      </div>
    );
  }

  return (
    <form ref={form} onSubmit={send} noValidate className="space-y-5">
      <Field id="contact-email" label={t.email} type="email" dir="ltr" autoComplete="email" maxLength={254} className="rtl:text-right" value={typed ?? user?.email ?? ""} onChange={setTyped} error={tried ? bad.email : null} />
      <Field id="contact-subject" label={t.subject} maxLength={150} value={subject} onChange={setSubject} error={tried ? bad.subject : null} />
      <div className="space-y-1.5">
        <Label htmlFor="contact-message">{t.message}</Label>
        <Textarea
          id="contact-message"
          rows={7}
          maxLength={5000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          aria-invalid={tried && !!bad.message}
          aria-describedby={tried && bad.message ? "contact-message-help" : undefined}
        />
        {tried && bad.message && (
          <p id="contact-message-help" role="alert" className="text-xs text-danger">{bad.message}</p>
        )}
      </div>
      {/* Out of sight, and skipped by keyboards and screen readers: only a robot fills it in. */}
      <div aria-hidden className="absolute h-0 w-0 overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </label>
      </div>
      {(state === "failed" || state === "full") && (
        <InlineAlert tone="error" title={t.notSent}>{state === "full" ? t.tooMany : t.tryAgain}</InlineAlert>
      )}
      <Button type="submit" loading={state === "sending"}>{t.send}</Button>
    </form>
  );
}
