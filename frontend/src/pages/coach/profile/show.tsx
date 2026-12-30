import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import type { Shown } from "@/api/client";
import { siteOf } from "@/components/link-icon";
import { cn } from "@/lib/utils";
import { dayInWords, lengthOf, spanInWords } from "./dates";
import { short } from "./links";
import {
  AWARDS,
  DEGREES,
  GENDERS,
  JOB_TYPES,
  LEVELS,
  MARITAL,
  MILITARY,
  YES_NO,
  linksOf,
  textOf,
  wishesRows,
  yearsText,
  type ListKey,
  type SectionId,
  type Sections,
} from "./model";

/** The parts of a finished profile. */
export type Part = "work" | "education" | "skills" | "languages" | "certificates" | "projects" | "achievements" | "wishes";

/** What an empty part says, and where its Add button leads. */
export const EMPTY: Record<Part, { title: string; text: string; add: string; section: SectionId; list?: ListKey }> = {
  work: { title: "Work", text: "Jobs, internships and freelance work.", add: "Add a job", section: "experience", list: "work" },
  education: { title: "Education", text: "Degrees, courses and training.", add: "Add a degree", section: "education", list: "degrees" },
  skills: { title: "Skills", text: "Tools and skills you'd be happy to be asked about.", add: "Add skills", section: "skills" },
  languages: { title: "Languages", text: "Languages you can work in.", add: "Add languages", section: "skills" },
  certificates: { title: "Certificates", text: "Certificates, with who gave them.", add: "Add a certificate", section: "skills", list: "certificates" },
  projects: { title: "Projects", text: "Things you built, at work or on your own.", add: "Add a project", section: "projects", list: "projects" },
  achievements: { title: "Achievements", text: "Awards, publications and volunteering.", add: "Add an achievement", section: "projects", list: "achievements" },
  wishes: { title: "What I'm looking for", text: "The job you want next.", add: "Add what you want", section: "looking-for" },
};

const dot = (...parts: (string | false)[]) => parts.filter(Boolean).join(" · ");
const comma = (...parts: string[]) => parts.filter(Boolean).join(", ");

function Lines({ text }: { text: string }) {
  const lines = text.split("\n").filter((l) => l.trim());
  if (lines.length < 2) return <p className="mt-2 max-w-prose text-body text-copy">{text}</p>;
  return (
    <ul className="mt-2 max-w-prose list-disc space-y-1 pl-[1.1em] text-body text-copy marker:text-muted-foreground">
      {lines.map((l, i) => (
        <li key={i}>{l.replace(/^\s*[-•*–]\s+/, "")}</li>
      ))}
    </ul>
  );
}

const Entry = ({ title, sub, meta, children }: { title: ReactNode; sub?: string; meta?: string; children?: ReactNode }) => (
  <li className="[overflow-wrap:anywhere]">
    <p className="text-body font-semibold text-foreground">{title}</p>
    {sub && <p className="text-body text-copy">{sub}</p>}
    {meta && <p className="text-caption text-muted-foreground">{meta}</p>}
    {children}
  </li>
);

/** Null when the part is empty. */
export function partOf(part: Part, p: Sections): ReactNode {
  const { skills } = p;
  switch (part) {
    case "work": {
      const level = dot(textOf(LEVELS, p.about.level), p.about.years !== null && `${yearsText(p.about.years)} of work`);
      if (!p.work.length && !level) return null;
      return (
        <div className="space-y-4">
          {level && <p className="text-body text-muted-foreground">{level}</p>}
          {p.work.length > 0 && (
            <ol className="relative space-y-7 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-0.5 before:bg-border">
              {p.work.map((j) => (
                <li key={j.id} className="relative pl-7 [overflow-wrap:anywhere]">
                  <span
                    aria-hidden
                    className={cn(
                      "absolute left-0 top-[7px] h-3 w-3 rounded-full ring-4 ring-card",
                      j.now ? "bg-primary-strong" : "border-2 border-primary-strong bg-card"
                    )}
                  />
                  <h3 className="font-sans text-title-sm text-foreground">{j.title || j.company}</h3>
                  <p className="text-body text-foreground">{comma(j.title && j.company, j.place)}</p>
                  <p className="tabular text-caption text-muted-foreground">{dot(spanInWords(j), lengthOf(j), textOf(JOB_TYPES, j.type))}</p>
                  {j.details && <Lines text={j.details} />}
                </li>
              ))}
            </ol>
          )}
        </div>
      );
    }
    case "education":
      return p.education.length ? (
        <ul className="space-y-4">
          {p.education.map((e) => (
            <Entry
              key={e.id}
              title={comma(textOf(DEGREES, e.level), e.degree) || e.school}
              sub={e.level || e.degree ? e.school : ""}
              meta={dot(e.kind === "course" && "Course", spanInWords(e), e.grade)}
            >
              {e.details && <Lines text={e.details} />}
            </Entry>
          ))}
        </ul>
      ) : null;
    case "skills":
      return skills.skills.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {skills.skills.map((s) => (
            <li key={s} className="rounded-sm bg-secondary px-2.5 py-1 text-label text-secondary-foreground [overflow-wrap:anywhere]">
              {s}
            </li>
          ))}
        </ul>
      ) : null;
    case "languages":
      return skills.languages.length ? <p className="text-body text-foreground [overflow-wrap:anywhere]">{skills.languages.join(", ")}</p> : null;
    case "certificates":
      return skills.certificates.length ? (
        <ul className="space-y-3">
          {skills.certificates.map((c) => (
            <Entry key={c.name} title={c.name} sub={comma(c.issuer, c.year)} />
          ))}
        </ul>
      ) : null;
    case "projects":
      return p.projects.length ? (
        <ul className="space-y-4">
          {p.projects.map((x) => (
            <Entry
              key={x.id}
              title={
                x.link ? (
                  <a href={x.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-link underline-offset-4 hover:underline">
                    {x.name}
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  </a>
                ) : (
                  x.name
                )
              }
            >
              {x.details && <Lines text={x.details} />}
            </Entry>
          ))}
        </ul>
      ) : null;
    case "achievements":
      return p.achievements.length ? (
        <ul className="space-y-3">
          {p.achievements.map((a) => (
            <Entry key={a.id} title={a.title} sub={a.org} meta={dot(textOf(AWARDS, a.kind), a.year)} />
          ))}
        </ul>
      ) : null;
    case "wishes": {
      const rows = wishesRows(p);
      return rows.length ? (
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[9rem_1fr]">
          {rows.map(([k, v]) => (
            <div key={k} className="sm:contents">
              <dt className="text-body text-muted-foreground">{k}</dt>
              <dd className="whitespace-pre-line text-body text-foreground [overflow-wrap:anywhere]">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null;
    }
  }
}

export function ProfileLinks({ p }: { p: Sections }) {
  return (
    <ul className="space-y-1" aria-label="Social links and website">
      {linksOf(p).map((l) => {
        const { name, Icon } = siteOf(l);
        // "linkedin.com/in/omar" says it twice next to the name, so only the last part stays.
        const rest = name ? (short(l).split("/").filter(Boolean).slice(1).pop() ?? "") : short(l);
        return (
          <li key={l}>
            <a
              href={/^https?:\/\//i.test(l) ? l : `https://${l}`}
              target="_blank"
              rel="noreferrer nofollow"
              className="flex min-h-9 items-center gap-2.5 rounded-sm text-body text-foreground underline-offset-4 [overflow-wrap:anywhere] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
              <span className="min-w-0">
                {name && <span className="font-semibold">{name}</span>}
                {name && rest && " "}
                <span className={name ? "text-muted-foreground" : ""}>{rest}</span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** Contact and personal details. `shown` marks the ones that are on the public page. */
export function PrivateFacts({ p, email, shown }: { p: Sections; email: string; shown?: readonly Shown[] }) {
  const { about, personal: me } = p;
  const rows: [Shown, string, string][] = [
    ["phone", "Phone", comma(about.phone, about.phone2)],
    ["email", "Email", email],
    ["birth", "Born", dayInWords(me.birth)],
    ["gender", "Gender", textOf(GENDERS, me.gender)],
    ["nationality", "Nationality", me.nationality],
    ["military", "Military service", textOf(MILITARY, me.military)],
    ["marital", "Marital status", textOf(MARITAL, me.marital)],
    ["licence", "Driving licence", textOf(YES_NO, me.licence)],
  ];
  return (
    <dl className="space-y-2">
      {rows
        .filter(([, , v]) => v)
        .map(([part, k, v]) => (
          <div key={k}>
            <dt className="text-caption text-muted-foreground">
              {k}
              {shown?.includes(part) && <span className="font-semibold text-foreground"> · Public</span>}
            </dt>
            <dd className="text-body text-foreground [overflow-wrap:anywhere]">{v}</dd>
          </div>
        ))}
    </dl>
  );
}
