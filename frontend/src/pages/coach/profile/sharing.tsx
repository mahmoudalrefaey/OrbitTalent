import { useId, useRef, useState } from "react";
import { Copy, ExternalLink, Globe, Lock, SlidersHorizontal } from "lucide-react";
import { api, type CandidateProfile, type Shown } from "@/api/client";
import { PrivacyLink } from "@/components/cv-consent";
import { useToast } from "@/components/toast";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { cn, errorText } from "@/lib/utils";
import { linksOf } from "./model";
import type { ProfileStore } from "./use-profile";

type Has = (p: CandidateProfile, email: string) => unknown;
/** Each part of the profile that has a switch, and whether there's anything in it yet. */
const GROUPS: { title: string; note?: string; parts: [Shown, string, Has][] }[] = [
  {
    title: "Your work",
    parts: [
      ["photo", "Photo", (p) => p.photo],
      ["place", "City and country", (p) => p.about.city || p.about.country],
      ["links", "Social links and website", (p) => linksOf(p).length],
      ["work", "Work and experience", (p) => p.work.length || p.about.level || p.about.years !== null],
      ["education", "Education", (p) => p.education.length],
      ["skills", "Skills, languages and certificates", (p) => Object.values(p.skills).some((x) => x.length)],
      ["projects", "Projects", (p) => p.projects.length],
      ["achievements", "Achievements", (p) => p.achievements.length],
    ],
  },
  {
    title: "What you're looking for",
    note: "Your employer could see this too, if they get the link.",
    parts: [
      ["wishes", "The job you want and when you can start", ({ wishes: w }) => w.search || w.start || w.relocate || [w.types, w.roles, w.places, w.ways].some((x) => x.length)],
      ["salary", "Lowest salary", (p) => p.wishes.salary],
      ["visa", "Visa or work permit", (p) => p.wishes.visa],
    ],
  },
  {
    title: "Contact and personal details",
    parts: [
      ["email", "Email", (_, email) => email],
      ["phone", "Phone", (p) => p.about.phone || p.about.phone2],
      ["birth", "Birth date", (p) => p.personal.birth],
      ["gender", "Gender", (p) => p.personal.gender],
      ["nationality", "Nationality", (p) => p.personal.nationality],
      ["military", "Military service", (p) => p.personal.military],
      ["marital", "Marital status", (p) => p.personal.marital && p.personal.marital !== "prefer_not"],
      ["licence", "Driving licence", (p) => p.personal.licence],
    ],
  },
];

/** The switch that makes a profile public, and what to do with the link. `choose` opens the choices. */
export function Sharing({ store, profile, email, choose = false }: { store: ProfileStore; profile: CandidateProfile; email: string; choose?: boolean }) {
  const toast = useToast();
  const id = useId();
  const [choosing, setChoosing] = useState(choose);
  const [busy, setBusy] = useState(false);
  const { on, slug } = profile.sharing;
  const link = `${window.location.origin}/p/${slug}`;

  async function turn(next: boolean) {
    setBusy(true);
    try {
      await store.show(await api.shareProfile(next ? { on: true, agreed: true } : { on: false }));
      toast({ tone: "success", message: next ? "Your profile is public. Copy the link to share it." : "Your profile is private again. The link stopped working." });
      setChoosing(false);
    } catch (e) {
      toast({ tone: "error", message: errorText(e) });
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast({ tone: "success", message: "Link copied." });
    } catch {
      toast({ tone: "error", message: `Copying didn't work. The link is ${link}` });
    }
  }

  return (
    <section aria-labelledby={id} className="rounded-lg border border-border bg-card p-4">
      <div className="flex min-h-8 items-center gap-2">
        {on ? <Globe className="h-4 w-4 shrink-0 text-foreground" aria-hidden /> : <Lock className="h-4 w-4 shrink-0 text-foreground" aria-hidden />}
        <h2 id={id} className="mr-auto font-sans text-label font-semibold text-foreground">
          Public profile
        </h2>
        <Switch checked={on} disabled={busy} aria-labelledby={id} onCheckedChange={(next) => (next ? setChoosing(true) : void turn(false))} />
      </div>
      <p className="mt-1 text-caption text-muted-foreground">
        {on ? "On. Anyone with the link can see what you chose." : "Off. Only you can see your profile."}
      </p>
      {on && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button type="button" variant="secondary" className="px-2" onClick={() => void copy()}>
            <Copy aria-hidden /> Copy link
          </Button>
          <a href={link} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "secondary" }), "px-2")}>
            <ExternalLink aria-hidden /> See it
          </a>
        </div>
      )}
      <Button type="button" variant="ghost" className="-mb-2 -ml-2 mt-1 px-2 text-link" onClick={() => setChoosing(true)}>
        <SlidersHorizontal aria-hidden /> Choose what people see
      </Button>
      {choosing && <Choices store={store} profile={profile} email={email} busy={busy} onPublish={() => void turn(true)} onClose={() => setChoosing(false)} />}
    </section>
  );
}

function Choices({
  store,
  profile,
  email,
  busy,
  onPublish,
  onClose,
}: {
  store: ProfileStore;
  profile: CandidateProfile;
  email: string;
  busy: boolean;
  onPublish: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const { on } = profile.sharing;
  const [show, setShow] = useState<Shown[]>(profile.sharing.show);
  const [waiting, setWaiting] = useState(0);
  const [error, setError] = useState("");
  /** One save after another, so quick presses can't arrive in the wrong order. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  function flip(part: Shown, to: boolean) {
    const next = to ? [...show, part] : show.filter((s) => s !== part);
    setShow(next);
    setError("");
    setWaiting((n) => n + 1);
    queue.current = queue.current.then(async () => {
      try {
        // `on` is left as it is: only the button below makes a profile public.
        await store.show(await api.shareProfile({ on, show: next }));
      } catch (e) {
        setError(`${errorText(e)} Your last change isn't saved.`);
        setShow(store.latest()?.sharing.show ?? profile.sharing.show);
      } finally {
        setWaiting((n) => n - 1);
      }
    });
  }

  return (
    <Dialog
      title={on ? "What people see" : "Choose what people see"}
      onClose={onClose}
      footer={
        on ? (
          <Button type="button" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Keep it private
            </Button>
            <Button type="button" loading={busy} disabled={waiting > 0} onClick={onPublish}>
              Make it public
            </Button>
          </>
        )
      }
    >
      <p className="text-body text-copy">
        {on
          ? "Changes here show on your public page straight away."
          : "You get a link to share. Anyone who has it can see what's switched on here, and could copy it. You can switch it off at any time."}{" "}
        Your name, headline and summary are always there.
      </p>
      {!on && (
        <p className="text-caption text-muted-foreground">
          Search engines are asked not to list it. <PrivacyLink>Privacy policy</PrivacyLink>.
        </p>
      )}
      {error && (
        <p role="alert" className="text-body text-danger">
          {error}
        </p>
      )}
      {GROUPS.map(({ title, note, parts }) => (
        <section key={title} aria-label={title}>
          <h3 className="font-sans text-label font-semibold text-foreground">{title}</h3>
          {note && <p className="text-caption text-muted-foreground">{note}</p>}
          <ul className="mt-1 divide-y divide-border">
            {parts.map(([part, label, has]) => (
              <li key={part}>
                <div className="flex min-h-11 items-center justify-between gap-4 py-1.5">
                  <label htmlFor={`${id}-${part}`} className="flex-1 cursor-pointer text-body text-foreground">
                    {label}
                    {!has(profile, email) && <span className="text-caption text-muted-foreground"> (empty)</span>}
                  </label>
                  <Switch id={`${id}-${part}`} checked={show.includes(part)} onCheckedChange={(to) => flip(part, to)} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Dialog>
  );
}
