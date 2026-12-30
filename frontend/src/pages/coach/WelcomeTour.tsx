import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Check, Link2, Minus, Plus } from "lucide-react";
import { api } from "@/api/client";
import { InlineAlert } from "@/components/feedback";
import { OrbitRing } from "@/components/fit";
import { Logo } from "@/components/logo";
import { OrbitParts } from "@/components/orbit-parts";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth";
import { usePageMeta } from "@/lib/page-meta";
import { firstName, initials } from "@/lib/people";
import { cn, errorText } from "@/lib/utils";
import { useCvUpload } from "./cv-upload";

/** Shown once, after step 2 of joining: what a job seeker can do here, and where to begin. */
export default function WelcomeTour() {
  usePageMeta("Welcome · Orbit Talent", "What you can do with Orbit Talent.");
  const { user, updateMe } = useAuth();
  const nav = useNavigate();
  const [failed, setFailed] = useState("");
  const [leaving, setLeaving] = useState(false);
  const cv = useCvUpload({ onDone: () => void goHome() });
  const name = user?.name ?? "";

  async function goHome() {
    setLeaving(true);
    setFailed("");
    try {
      updateMe(await api.updateMe({ welcomed: true }));
      nav("/me", { replace: true });
    } catch (e) {
      setFailed(errorText(e));
      setLeaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex h-16 max-w-[1080px] items-center justify-between px-4 sm:px-6">
        <Logo variant="full" height={26} />
        <ThemeToggle />
      </header>
      <main className="come-in mx-auto max-w-[1080px] px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
        <div className="flex flex-col-reverse gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-title-lg text-foreground [overflow-wrap:anywhere] sm:text-display-sm">
              Your account is ready{name && `, ${firstName(name)}`}
            </h1>
            <p className="mt-3 max-w-[54ch] text-body-lg text-copy">
              It all starts with your CV. Add it once, and use it for everything below.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {cv.input}
              <Button size="lg" loading={cv.busy} disabled={leaving} onClick={cv.pick}>
                <Plus aria-hidden /> Add my CV
              </Button>
              <Button size="lg" variant="ghost" disabled={cv.busy || leaving} onClick={() => void goHome()}>
                Look around first
              </Button>
            </div>
            <p className="mt-3 text-caption text-muted-foreground">PDF or Word, up to 5 MB. Only you can see it.</p>
            {(cv.error || failed) && (
              <InlineAlert tone="error" title={cv.error ? "That file didn't upload" : "That didn't work"} className="mt-4">
                {cv.error || failed}
              </InlineAlert>
            )}
          </div>
          <OrbitParts filled={4} className="h-24 w-24 shrink-0 text-foreground sm:h-44 sm:w-44">
            <Check className="h-7 w-7 text-foreground sm:h-11 sm:w-11" strokeWidth={2.5} />
          </OrbitParts>
        </div>

        <h2 className="mb-4 mt-12 text-title-md text-foreground">What you can do here</h2>
        <div className="grid gap-3 md:grid-cols-5">
          <Offer className="bg-accent md:col-span-3" title="See how your CV fits a job" text="Paste a job you like. You see what your CV already shows and what's missing.">
            <div className="flex items-center gap-5">
              <OrbitRing value={72} size={92}>
                <span className="tabular text-title-sm text-foreground">72</span>
              </OrbitRing>
              <ul className="space-y-1.5 text-label text-foreground">
                <Need met>React</Need>
                <Need met>TypeScript</Need>
                <Need>Testing</Need>
              </ul>
            </div>
          </Offer>
          <Offer dark className="bg-[#17153B] text-[#F3EFEA] dark:bg-[#2E2A45] md:col-span-2" title="Say it better, truthfully" text="We suggest clearer wording for that job. You approve each change before it's used.">
            <p className="text-body text-[#F3EFEA]/75">
              <span className="sr-only">Before: </span>
              <s className="decoration-[#F3EFEA]/50">Worked on the website.</s>
            </p>
            <p className="mt-1.5 text-body font-semibold">
              <span className="sr-only">After: </span>Built the website&apos;s checkout in React.
            </p>
          </Offer>
          <Offer className="border border-border bg-card md:col-span-2" title="A profile made from your CV" text="We suggest what to fill in. You check it before it's saved.">
            <div className="flex items-center gap-3">
              <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-secondary font-display text-title-sm">
                {initials(name)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-label font-semibold text-foreground">{name || "Your name"}</span>
                <span className="block text-caption text-muted-foreground">Frontend Engineer, 4 years</span>
              </span>
            </div>
          </Offer>
          <Offer className="bg-sunflower-tint md:col-span-3" title="One link to share" text="Your profile is private. Make it public when you want, and choose what people see.">
            <div className="flex w-full max-w-sm items-center gap-3 rounded-md border border-border bg-card px-3.5 py-3">
              <Link2 className="h-5 w-5 shrink-0 text-foreground" aria-hidden />
              <span className="min-w-0 truncate text-label text-foreground">orbit-talent.com/p/your-link</span>
              <span aria-hidden className="ml-auto flex h-6 w-11 shrink-0 items-center justify-end rounded-full bg-foreground p-0.5">
                <span className="h-5 w-5 rounded-full bg-card" />
              </span>
            </div>
          </Offer>
        </div>
        <p className="mt-3 text-caption text-muted-foreground">The job, scores and lines above are examples.</p>
      </main>
    </div>
  );
}

function Offer({ title, text, className, dark, children }: { title: string; text: string; className: string; dark?: boolean; children: ReactNode }) {
  return (
    <section className={cn("flex flex-col justify-between gap-6 rounded-lg p-5 sm:p-6", className)}>
      <div>
        <h3 className="text-title-sm">{title}</h3>
        <p className={cn("mt-1 max-w-[46ch] text-body", dark ? "text-[#F3EFEA]/85" : "text-copy")}>{text}</p>
      </div>
      <div>{children}</div>
    </section>
  );
}

function Need({ met, children }: { met?: boolean; children: ReactNode }) {
  const Icon = met ? Check : Minus;
  return (
    <li className="flex items-center gap-2">
      <Icon className={cn("h-4 w-4", met ? "text-success" : "text-muted-foreground")} aria-hidden />
      {children}
      <span className="text-caption text-copy">{met ? "shown" : "not shown yet"}</span>
    </li>
  );
}
