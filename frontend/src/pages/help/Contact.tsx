import { Link, useSearchParams } from "react-router";
import { usePageMeta } from "@/lib/page-meta";
import { ar } from "./ar";
import { ContactForm } from "./contact-form";
import { en } from "./en";
import { quiet } from "./text";

/** Write to us: what helps us answer, the form, and what happens after it's sent. */
export default function Contact() {
  const [params] = useSearchParams();
  const { lang, dir, contact } = params.get("lang") === "ar" ? ar : en;
  usePageMeta(`${contact.title} · Orbit Talent`, contact.description);

  return (
    <article lang={lang} dir={dir} className="container py-14 sm:py-20">
      <div className="mx-auto max-w-[1040px]">
        <header className="space-y-4">
          <h1 className="text-title-lg text-foreground sm:text-display-sm rtl:tracking-normal">{contact.title}</h1>
          <p className="max-w-prose text-body-lg text-muted-foreground rtl:leading-8">{contact.intro}</p>
          <div className="flex flex-wrap gap-x-6 text-body">
            <Link to={lang === "en" ? "/help" : "/help?lang=ar"} className={quiet}>{contact.toHelp}</Link>
            <Link to={lang === "en" ? "?lang=ar" : "/contact"} replace lang={lang === "en" ? "ar" : "en"} className={quiet}>
              {lang === "en" ? "العربية" : "English"}
            </Link>
          </div>
        </header>

        {/* Read in order on a phone: what to write, the form, what comes next. */}
        <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_1fr] lg:gap-x-14">
          <section aria-labelledby="before" className="lg:col-start-2">
            <h2 id="before" className="text-title-sm text-foreground">{contact.before.title}</h2>
            <ul className="mt-3 list-disc space-y-2.5 ps-5 text-body text-copy marker:text-muted-foreground rtl:leading-7">
              {contact.before.items.map((t) => <li key={t}>{t}</li>)}
            </ul>
          </section>

          <section aria-label={contact.title} className="rounded-xl border border-border bg-card p-5 sm:p-8 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:self-start">
            <ContactForm text={contact.form} />
          </section>

          <section aria-labelledby="after" className="lg:col-start-2">
            <h2 id="after" className="text-title-sm text-foreground">{contact.after.title}</h2>
            <ol className="mt-3 list-decimal space-y-2.5 ps-5 text-body text-copy marker:font-semibold marker:text-muted-foreground rtl:leading-7">
              {contact.after.items.map((t) => <li key={t}>{t}</li>)}
            </ol>
          </section>
        </div>
      </div>
    </article>
  );
}
