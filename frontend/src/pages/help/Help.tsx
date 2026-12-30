import { ChevronDown } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { usePageMeta } from "@/lib/page-meta";
import { ar } from "./ar";
import { ContactForm } from "./contact-form";
import { en } from "./en";

const quiet = "flex min-h-11 items-center font-medium text-link underline-offset-4 hover:underline";

/** Common questions and a way to write to us, in English and Arabic. */
export default function Help() {
  const [params] = useSearchParams();
  const help = params.get("lang") === "ar" ? ar : en;
  usePageMeta(help.lang === "en" ? "Help · Orbit Talent" : `${help.title} · Orbit Talent`, help.description);

  return (
    <article lang={help.lang} dir={help.dir} className="container py-14 sm:py-20">
      <div className="mx-auto max-w-[760px]">
        <header className="space-y-4">
          <h1 className="text-title-lg text-foreground sm:text-display-sm rtl:tracking-normal">{help.title}</h1>
          <p className="max-w-prose text-body-lg text-muted-foreground rtl:leading-8">{help.intro}</p>
          <div className="flex flex-wrap gap-x-6 text-body">
            <a href="#write" className={quiet}>{help.write}</a>
            <Link to={help.lang === "en" ? "?lang=ar" : "/help"} replace lang={help.lang === "en" ? "ar" : "en"} className={quiet}>
              {help.lang === "en" ? "العربية" : "English"}
            </Link>
          </div>
        </header>

        {help.groups.map((g) => (
          <section key={g.id} aria-labelledby={g.id} className="mt-12">
            <h2 id={g.id} className="scroll-mt-24 text-title-md text-foreground">{g.title}</h2>
            <div className="mt-3 divide-y divide-border border-y border-border">
              {g.items.map((item) => (
                <details key={item.id} id={item.id} className="group scroll-mt-24">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-3 text-body-lg font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-base group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="max-w-prose space-y-3 pb-6 text-body-lg text-copy rtl:leading-8">
                    {item.a.map((p, i) => <p key={i}>{p}</p>)}
                  </div>
                </details>
              ))}
            </div>
          </section>
        ))}

        <section aria-labelledby="write" className="mt-14 rounded-xl border border-border bg-card p-5 sm:p-8">
          <h2 id="write" className="scroll-mt-28 text-title-md text-foreground">{help.form.title}</h2>
          <p className="mb-6 mt-1 text-body-lg text-muted-foreground rtl:leading-8">{help.form.about}</p>
          <div className="max-w-lg">
            <ContactForm text={help.form} />
          </div>
        </section>
      </div>
    </article>
  );
}
