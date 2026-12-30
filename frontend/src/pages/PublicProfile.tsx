import { useEffect } from "react";
import { Link, useParams } from "react-router";
import { MapPin } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { ApiError, api } from "@/api/client";
import { Logo } from "@/components/logo";
import { buttonVariants } from "@/components/ui/button";
import { usePageMeta } from "@/lib/page-meta";
import { linksOf } from "./coach/profile/model";
import { PhotoView } from "./coach/profile/photo";
import { PrivateFacts, ProfileLinks, partOf, type Part } from "./coach/profile/show";
import { ProfileState } from "./coach/profile/state";

const GROUPS: { title: string; parts: [Part, string][] }[] = [
  { title: "Work", parts: [["work", ""]] },
  { title: "Education", parts: [["education", ""]] },
  { title: "Skills and languages", parts: [["skills", "Skills"], ["languages", "Languages"], ["certificates", "Certificates"]] },
  { title: "Projects and achievements", parts: [["projects", "Projects"], ["achievements", "Achievements"]] },
];

/** /p/:slug. What a job seeker chose to show to anyone who has their link. */
export default function PublicProfile() {
  const { slug = "" } = useParams();
  const { data: p, error, refetch } = useQuery({
    queryKey: ["public-profile", slug],
    queryFn: () => api.publicProfile(slug),
    retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status < 500),
  });
  const missing = error instanceof ApiError && error.status === 404;
  usePageMeta(p ? `${p.name || "Profile"} | Orbit Talent` : "Profile | Orbit Talent", "A profile shared with Orbit Talent.");
  useEffect(() => {
    const tag = document.createElement("meta");
    tag.name = "robots";
    tag.content = "noindex, nofollow";
    document.head.append(tag);
    return () => tag.remove();
  }, []);

  const place = p && [p.about.city, p.about.country].filter(Boolean).join(", ");
  const wishes = p && partOf("wishes", p);
  const personal = p && (p.email || p.about.phone || p.about.phone2 || Object.values(p.personal).some(Boolean));

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="mx-auto flex w-full max-w-[1080px] items-center px-4 py-5 sm:px-6">
        <Link to="/" className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo height={24} />
        </Link>
      </header>
      <main className="mx-auto w-full max-w-[1080px] flex-1 px-4 pb-16 pt-4 sm:px-6">
        {missing ? (
          <div className="mx-auto max-w-prose py-16 text-center">
            <h1 className="text-title-lg text-foreground">This profile isn&apos;t public</h1>
            <p className="mb-6 mt-2 text-body text-copy">Its owner may have made it private, or the link may be incomplete.</p>
            <Link to="/" className={buttonVariants({ variant: "secondary" })}>
              Go to Orbit Talent
            </Link>
          </div>
        ) : !p ? (
          <ProfileState failed={!!error} retry={() => void refetch()} what="This profile" />
        ) : (
          <div className="grid items-start gap-8 lg:grid-cols-[264px_minmax(0,1fr)] lg:gap-12">
            <aside aria-label="About" className="space-y-6">
              <div className="flex items-center gap-4 lg:flex-col lg:items-start lg:gap-5">
                <PhotoView photo={p.photo} load={() => api.publicPhoto(slug)} name={p.name} size={88} className="lg:hidden" />
                <PhotoView photo={p.photo} load={() => api.publicPhoto(slug)} name={p.name} size={148} className="hidden lg:flex" />
                <div className="min-w-0 space-y-1.5 [overflow-wrap:anywhere]">
                  <h1 className="text-title-lg text-foreground">{p.name || "Profile"}</h1>
                  {p.about.headline && <p className="text-body-lg text-copy">{p.about.headline}</p>}
                  {place && (
                    <p className="flex items-center gap-2 text-body text-muted-foreground">
                      <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                      {place}
                    </p>
                  )}
                </div>
              </div>
              {linksOf(p).length > 0 && <ProfileLinks p={p} />}
              {personal && (
                <section aria-label="Contact and personal details" className="rounded-lg bg-secondary p-4">
                  <PrivateFacts p={p} email={p.email} />
                </section>
              )}
            </aside>
            <div className="min-w-0 space-y-5">
              {p.about.summary && (
                <p className="max-w-prose whitespace-pre-line text-body-lg text-copy [overflow-wrap:anywhere]">{p.about.summary}</p>
              )}
              {wishes && (
                <section aria-labelledby="p-wishes" className="rounded-lg bg-accent p-5 sm:p-6">
                  <h2 id="p-wishes" className="mb-4 text-title-md text-foreground">
                    Looking for
                  </h2>
                  {wishes}
                </section>
              )}
              {GROUPS.map(({ title, parts }) => {
                const shown = parts.map(([part, name]) => [name, partOf(part, p)] as const).filter(([, x]) => x);
                return shown.length ? (
                  <section key={title} aria-label={title} className="rounded-lg border border-border bg-card p-5 sm:p-6">
                    <h2 className="mb-4 text-title-md text-foreground">{title}</h2>
                    <div className="space-y-6">
                      {shown.map(([name, x]) => (
                        <div key={name} className="space-y-2">
                          {name && <h3 className="font-sans text-label text-muted-foreground">{name}</h3>}
                          {x}
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null;
              })}
            </div>
          </div>
        )}
      </main>
      <footer className="border-t border-border">
        <p className="mx-auto flex w-full max-w-[1080px] flex-wrap gap-x-4 px-4 py-5 text-caption text-muted-foreground sm:px-6">
          Made with Orbit Talent
          <Link to="/privacy" className="text-link underline-offset-4 hover:underline">
            Privacy
          </Link>
        </p>
      </footer>
    </div>
  );
}
