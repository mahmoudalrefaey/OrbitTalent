import { useState, type ReactNode } from "react";
import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { api } from "@/api/client";
import { useAuth } from "@/context/auth";
import { InlineAlert } from "@/components/feedback";
import { useTheme, type ThemeChoice } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn, errorText } from "@/lib/utils";

/** Settings cards that are the same for job seekers and hiring teams. */

export function DevicesCard() {
  const { logoutEverywhere } = useAuth();
  const { busy, error, run } = useAction(logoutEverywhere);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Devices</CardTitle>
        <CardDescription>
          Signed in somewhere you shouldn&apos;t be? This signs you out here and everywhere else. Another device can
          take up to an hour to notice.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <InlineAlert tone="error" title="You're still signed in">
            {error}
          </InlineAlert>
        )}
        <Button variant="secondary" loading={busy} onClick={run}>
          Sign out everywhere
        </Button>
      </CardContent>
    </Card>
  );
}

const THEMES: { value: ThemeChoice; label: string; icon: LucideIcon }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "Match my device", icon: Monitor },
];

export function AppearanceCard() {
  const { choice, setChoice } = useTheme();
  return (
    <Card>
      <CardHeader>
        <CardTitle id="appearance-h">Appearance</CardTitle>
        <CardDescription>Applies straight away, on this device.</CardDescription>
      </CardHeader>
      <CardContent>
        <div role="radiogroup" aria-labelledby="appearance-h" className="grid gap-2 sm:grid-cols-3">
          {THEMES.map((t) => (
            <label
              key={t.value}
              className={cn(
                "relative flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-label transition-colors focus-within:ring-2 focus-within:ring-ring",
                choice === t.value
                  ? "border-primary bg-primary-tint font-semibold text-primary-tint-foreground"
                  : "border-border text-foreground hover:bg-secondary"
              )}
            >
              <input
                type="radio"
                name="theme"
                value={t.value}
                checked={choice === t.value}
                onChange={() => setChoice(t.value)}
                className="sr-only"
              />
              <t.icon className="h-4 w-4" aria-hidden /> {t.label}
            </label>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

/** `children` says what's in the file. */
export function YourDataCard({ children }: { children: ReactNode }) {
  const { busy, error, run } = useAction(api.downloadMyData);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your data</CardTitle>
        <CardDescription>{children}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <InlineAlert tone="error" title="Your data wasn't downloaded">
            {error}
          </InlineAlert>
        )}
        <Button variant="secondary" loading={busy} onClick={run}>
          Download my data
        </Button>
      </CardContent>
    </Card>
  );
}

function useAction(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run() {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}
