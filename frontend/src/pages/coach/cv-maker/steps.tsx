import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { gist, type SectionId, type Sections } from "../profile/model";

/** The way to a finished CV. The first five fill the profile. */
export const STEPS = [
  { id: "about", title: "About you" },
  { id: "work", title: "Work" },
  { id: "education", title: "Education" },
  { id: "skills", title: "Skills" },
  { id: "more", title: "Projects" },
  { id: "wording", title: "Wording" },
  { id: "design", title: "Design" },
] as const;
export type StepId = (typeof STEPS)[number]["id"];

export const FORMS: Partial<Record<StepId, { title: string; note: string; parts: SectionId[] }>> = {
  about: { title: "About you", note: "This goes at the top of your CV.", parts: ["about", "contact", "links"] },
  work: { title: "Your work", note: "Every job counts, also part-time work, training and freelance. No job yet? Go on to the next step.", parts: ["experience"] },
  education: { title: "Your education", note: "Add your degree or school first, then any courses.", parts: ["education"] },
  skills: { title: "Skills and languages", note: "Add what you can really do. Employers search for these words.", parts: ["skills"] },
  more: { title: "Projects and more", note: "This step is optional. It helps most when you don't have much work experience yet.", parts: ["projects"] },
};

/** Where you are, and a way to every other step. */
export function StepList({ now, profile, worded, onGo }: { now: StepId; profile: Sections; worded: boolean; onGo: (id: StepId) => void }) {
  const at = STEPS.findIndex((s) => s.id === now);
  const done = (id: StepId) => {
    if (id === "wording") return worded;
    if (id === "about") return !!(profile.about.headline || profile.about.summary);
    if (id === "work") return profile.work.length > 0;
    return !!FORMS[id] && !!gist(FORMS[id].parts[0], profile);
  };
  return (
    <nav aria-label="Steps">
      <ol className="flex gap-1 sm:gap-2">
        {STEPS.map((s, i) => {
          const current = s.id === now;
          const ready = done(s.id);
          return (
            <li key={s.id} className="min-w-0 flex-1">
              <button
                type="button"
                aria-current={current ? "step" : undefined}
                aria-label={`Step ${i + 1}: ${s.title}${ready && !current ? ", filled in" : ""}`}
                onClick={() => onGo(s.id)}
                className="group flex min-h-11 w-full flex-col items-center gap-1.5 rounded-md py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:items-start"
              >
                <span
                  aria-hidden
                  className={cn(
                    "h-1.5 w-full rounded-full transition-colors duration-base",
                    current ? "bg-primary" : ready ? "bg-foreground/70" : "bg-border group-hover:bg-foreground/30"
                  )}
                />
                <span
                  aria-hidden
                  className={cn(
                    "flex items-center gap-1 text-caption",
                    current ? "font-semibold text-foreground" : "text-muted-foreground group-hover:text-foreground"
                  )}
                >
                  {ready && !current ? <Check className="h-4 w-4" strokeWidth={2.5} /> : <span className="tabular">{i + 1}</span>}
                  <span className="hidden md:inline">{s.title}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-1 text-caption text-muted-foreground md:hidden">
        Step {at + 1} of {STEPS.length}: {STEPS[at].title}
      </p>
    </nav>
  );
}
