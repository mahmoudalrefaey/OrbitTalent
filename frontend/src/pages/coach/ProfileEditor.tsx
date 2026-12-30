import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useBlocker, useParams } from "react-router";
import { ArrowLeft, ChevronRight } from "lucide-react";
import type { CandidateProfile } from "@/api/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useAuth } from "@/context/auth";
import { cn } from "@/lib/utils";
import { EDIT, SECTIONS, gist, linksOf, type SectionId } from "./profile/model";
import { Photo } from "./profile/photo";
import { SectionForm, type Draft } from "./profile/section-form";
import { PrivateFacts, ProfileLinks, partOf, type Part } from "./profile/show";
import { ProfileState } from "./profile/state";
import { useProfile } from "./profile/use-profile";

/** /me/profile/edit/:section. Phones get the list of sections first; wider screens show it beside the form. */
export default function ProfileEditor() {
  const { section } = useParams();
  const { user } = useAuth();
  const store = useProfile();
  const { profile } = store;
  const [draft, setDraft] = useState<Draft | null>(null);
  const dirty = useRef(false);
  const onDirty = useCallback((now: boolean) => {
    dirty.current = now;
  }, []);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty.current && currentLocation.pathname !== nextLocation.pathname
  );
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, []);

  if (section && !SECTIONS.some((s) => s.id === section)) return <Navigate to={EDIT} replace />;
  const id = (section ?? "about") as SectionId;
  const back = cn(buttonVariants({ variant: "ghost" }), "-ml-3 px-3");

  return (
    <>
      <Link to="/me/profile" className={cn(back, section && "hidden md:inline-flex")}>
        <ArrowLeft aria-hidden /> Back to my profile
      </Link>
      {section && (
        <Link to={EDIT} className={cn(back, "md:hidden")}>
          <ArrowLeft aria-hidden /> All sections
        </Link>
      )}
      <h1 className={cn("mb-5 mt-1 text-title-lg text-foreground", section && "max-md:sr-only")}>Edit profile</h1>

      {!profile ? (
        <ProfileState failed={store.isError} retry={() => void store.refetch()} />
      ) : (
        <>
          {!section && (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card md:hidden">
              {SECTIONS.map((s) => (
                <li key={s.id}>
                  <Link to={`${EDIT}/${s.id}`} className="flex min-h-16 items-center gap-3 px-4 py-2 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                    <span className="min-w-0 flex-1">
                      <span className="block text-label font-semibold text-foreground">{s.title}</span>
                      <span className="block truncate text-caption text-muted-foreground">{gist(s.id, profile) || "Nothing yet"}</span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div
            className={cn(
              "items-start gap-6 md:grid md:grid-cols-[200px_minmax(0,1fr)] xl:grid-cols-[200px_minmax(0,1fr)_340px]",
              !section && "hidden"
            )}
          >
            <nav aria-label="Profile sections" className="sticky top-[calc(var(--bar-h)+2rem)] hidden md:block">
              <ul className="space-y-0.5">
                {SECTIONS.map((s) => (
                  <li key={s.id}>
                    <Link
                      to={`${EDIT}/${s.id}`}
                      aria-current={s.id === id ? "page" : undefined}
                      className={cn(
                        "flex min-h-11 items-center justify-between gap-2 rounded-md px-3 text-label transition-colors duration-quick focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        s.id === id
                          ? "bg-primary-tint font-semibold text-primary-tint-foreground"
                          : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                      )}
                    >
                      {s.title}
                      {!gist(s.id, profile) && <span className="text-caption font-normal">Empty</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="min-w-0 max-md:mt-2">
              <SectionForm key={id} id={id} store={store} profile={profile} onDraft={setDraft} onDirty={onDirty} />
            </div>
            <div className="mt-6 md:col-start-2 xl:col-start-3 xl:mt-0">
              <Preview id={id} draft={draft ?? { profile, name: user?.name ?? "" }} profile={profile} email={user?.email ?? ""} />
            </div>
          </div>
        </>
      )}

      {blocker.state === "blocked" && (
        <Dialog
          title="Leave without saving?"
          onClose={() => blocker.reset()}
          footer={
            <>
              <Button type="button" variant="quiet-danger" onClick={() => blocker.proceed()}>
                Leave without saving
              </Button>
              <Button type="button" onClick={() => blocker.reset()}>
                Keep editing
              </Button>
            </>
          }
        >
          <p className="text-body text-copy">What you changed in this section isn&apos;t saved yet.</p>
        </Dialog>
      )}
    </>
  );
}

const PARTS: Partial<Record<SectionId, Part[]>> = {
  experience: ["work"],
  education: ["education"],
  skills: ["skills", "languages", "certificates"],
  projects: ["projects", "achievements"],
  "looking-for": ["wishes"],
};

/** The section as it looks on the profile, following what's typed. */
function Preview({ id, draft: { profile: p, name }, profile, email }: { id: SectionId; draft: Draft; profile: CandidateProfile; email: string }) {
  const secret = id === "contact" || id === "personal";
  const parts = (PARTS[id] ?? []).map((part) => [part, partOf(part, p)] as const).filter(([, shown]) => shown);
  const empty = <p className="text-body text-muted-foreground">It appears here as you fill it in.</p>;
  return (
    <section aria-labelledby="preview" className="xl:sticky xl:top-[calc(var(--bar-h)+2rem)]">
      <h2 id="preview" className="mb-3 font-sans text-label font-semibold text-foreground">
        {secret ? (profile.sharing.on ? "Contact and personal" : "Only you see this") : "How it looks"}
      </h2>
      <div
        // A long preview scrolls inside its box, so it has to be reachable with the keyboard.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        role="group"
        aria-labelledby="preview"
        className="rounded-lg bg-card p-5 shadow-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring xl:max-h-[calc(100dvh-11rem)] xl:overflow-y-auto"
      >
        {id === "about" ? (
          <div className="space-y-4 [overflow-wrap:anywhere]">
            <div className="flex items-center gap-4">
              <Photo photo={profile.photo} name={name} size={72} />
              <div className="min-w-0">
                <p className="font-display text-title-md text-foreground">{name}</p>
                <p className="text-body text-copy">{p.about.headline}</p>
              </div>
            </div>
            {p.about.summary && <p className="whitespace-pre-line text-body text-copy">{p.about.summary}</p>}
          </div>
        ) : id === "links" ? (
          linksOf(p).length ? <ProfileLinks p={p} /> : empty
        ) : secret ? (
          <PrivateFacts p={p} email={email} shown={profile.sharing.on ? profile.sharing.show : undefined} />
        ) : parts.length ? (
          <div className="space-y-5 [&_dl>div]:!block [&_dl]:!grid-cols-1">
            {parts.map(([part, shown]) => (
              <div key={part}>{shown}</div>
            ))}
          </div>
        ) : (
          empty
        )}
      </div>
    </section>
  );
}
