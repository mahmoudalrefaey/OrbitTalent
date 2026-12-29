import { Link, useSearchParams } from "react-router";
import { usePageMeta } from "@/lib/page-meta";
import { PRIVACY_VERSION } from "@/lib/privacy";
import { ar } from "./ar";
import { en } from "./en";
import type { Block } from "./notice";

const date = (lang: string) =>
  new Intl.DateTimeFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(PRIVACY_VERSION)
  );

function Body({ block }: { block: Block }) {
  if ("p" in block) return <p>{block.p}</p>;
  if ("points" in block)
    return (
      <ul className="list-disc space-y-2 ps-5 marker:text-primary">
        {block.points.map((text, i) => <li key={i}>{text}</li>)}
      </ul>
    );
  return (
    <dl className="divide-y divide-border border-y border-border">
      {block.rows.map(([term, text]) => (
        <div key={term} className="gap-6 py-4 sm:grid sm:grid-cols-[11rem_minmax(0,1fr)]">
          <dt className="font-semibold text-foreground">{term}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The privacy notice, in English and Arabic (Egypt's data law asks for Arabic). */
export default function Privacy() {
  const [params] = useSearchParams();
  const notice = params.get("lang") === "ar" ? ar : en;
  usePageMeta(notice.lang === "en" ? "Privacy · Orbit Talent" : notice.title, notice.description);

  return (
    <article lang={notice.lang} dir={notice.dir} className="container py-14 sm:py-20">
      <header className="max-w-prose space-y-4 lg:ms-64">
        <h1 className="text-title-lg text-foreground sm:text-display-sm rtl:tracking-normal">{notice.title}</h1>
        <p className="text-body-lg text-muted-foreground rtl:leading-8">{notice.intro}</p>
        <div className="flex flex-wrap items-center gap-x-6 text-body text-muted-foreground">
          <p>{notice.updated}: <time dateTime={PRIVACY_VERSION}>{date(notice.lang)}</time></p>
          <Link
            to={notice.lang === "en" ? "?lang=ar" : "/privacy"}
            replace
            lang={notice.lang === "en" ? "ar" : "en"}
            className="flex h-11 items-center font-medium text-link underline-offset-4 hover:underline"
          >
            {notice.lang === "en" ? "العربية" : "English"}
          </Link>
        </div>
      </header>

      <div className="mt-10 lg:flex lg:gap-8">
        <nav aria-label={notice.contents} className="hidden w-56 shrink-0 lg:block">
          <ul className="sticky top-24 space-y-1">
            {notice.sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="block py-1.5 text-body text-muted-foreground transition-colors hover:text-foreground">
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 max-w-prose space-y-12">
          {notice.sections.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-24">
              <h2 className="text-title-md text-foreground">{s.title}</h2>
              <div className="mt-4 space-y-4 text-body-lg text-foreground/90 rtl:leading-8">
                {s.body.map((block, i) => <Body key={i} block={block} />)}
              </div>
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}
