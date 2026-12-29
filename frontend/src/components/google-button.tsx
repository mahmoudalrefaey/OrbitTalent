import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { GOOGLE_CLIENT_ID, inAppBrowser, loadGoogle, oneTimeCode, type GoogleButtonOptions } from "@/lib/google";

interface Props {
  text: "signin_with" | "signup_with";
  /** Google's answer, and the one-time code it was asked with. */
  onToken: (credential: string, code: string) => void;
  /** Set while something is still missing: pressing the button calls this instead of Google. */
  askFirst?: () => void;
  /** True while the page is signing the person in. */
  busy?: boolean;
}

/** "Sign in with Google", with the line that separates it from the email form below it. */
export function GoogleButton(props: Props) {
  if (!GOOGLE_CLIENT_ID) return null;
  if (inAppBrowser())
    return (
      <p className="mb-6 rounded-lg bg-info-tint px-4 py-3 text-body text-foreground/90">
        Google sign-in doesn&apos;t work inside this app. To use it, open this page in Chrome or
        Safari. You can also use your email below.
      </p>
    );
  return <LiveButton {...props} />;
}

function LiveButton({ text, onToken, askFirst, busy }: Props) {
  const { theme } = useTheme();
  const place = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [google, setGoogle] = useState<Awaited<ReturnType<typeof loadGoogle>> | null>(null);
  const [blocked, setBlocked] = useState(false);

  // Google keeps the first callback it's given, so hand it one that reads the latest.
  const answered = useRef(onToken);
  useEffect(() => {
    answered.current = onToken;
  });

  // Every attempt gets its own one-time code, so set Google up again after each answer.
  useEffect(() => {
    let active = true;
    Promise.all([loadGoogle(), oneTimeCode()])
      .then(([id, { code, hash }]) => {
        if (!active) return;
        id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce: hash,
          callback: ({ credential }) => {
            if (!active) return;
            answered.current(credential, code);
            setAttempt((n) => n + 1);
          },
        });
        setGoogle(id);
      })
      .catch(() => active && setBlocked(true)); // The email form still works.
    return () => {
      active = false;
    };
  }, [attempt]);

  // Google draws its button at a fixed width, 400 px at most.
  useLayoutEffect(() => {
    const measure = () => setWidth(Math.min(400, place.current?.parentElement?.clientWidth ?? 0));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    if (!google || !place.current || !width) return;
    const options: GoogleButtonOptions = {
      type: "standard",
      text,
      theme: theme === "dark" ? "outline_dark" : "outline",
      size: "large",
      width,
      locale: "en",
    };
    google.renderButton(place.current, options);
  }, [google, attempt, text, theme, width]);

  if (blocked) return null;
  return (
    <div className="mb-6">
      <div className="relative flex h-10 justify-center">
        {/* Google's frame is always light; without this it gets a white box in dark mode. */}
        <div
          ref={place}
          style={{ colorScheme: "light", visibility: busy ? "hidden" : undefined }}
          {...(askFirst ? { inert: "" } : {})}
        />
        {askFirst && google && !busy && (
          <button
            type="button"
            onClick={askFirst}
            aria-label={text === "signup_with" ? "Sign up with Google" : "Sign in with Google"}
            style={{ width }}
            className="absolute inset-y-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          />
        )}
        {busy && (
          <p role="status" className="absolute inset-0 flex items-center justify-center gap-2 text-body text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Signing you in…
          </p>
        )}
      </div>
      <div className="mt-6 flex items-center gap-3 text-caption text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or use your email
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
