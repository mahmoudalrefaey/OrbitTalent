import { useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { CalendarCheck, ChevronRight, FilePlus2, FileText, Lock, MapPin, Pencil, Plus } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { api, type CandidateProfile } from "@/api/client";
import { InlineAlert } from "@/components/feedback";
import { useToast } from "@/components/toast";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useAuth } from "@/context/auth";
import { cn, errorText } from "@/lib/utils";
import { FillDialog } from "./profile/fill";
import { useItems } from "./profile/items";
import { EDIT, isNew, linksOf, needsCv, type ListKey, type SectionId } from "./profile/model";
import { Photo } from "./profile/photo";
import { EMPTY, PrivateFacts, ProfileLinks, partOf, type Part } from "./profile/show";
import { Sharing } from "./profile/sharing";
import { ProfileState } from "./profile/state";
import { useProfile } from "./profile/use-profile";

const GROUPS: { title: string; section: SectionId; parts: Part[]; list?: ListKey }[] = [
  { title: "Work", section: "experience", parts: ["work"], list: "work" },
  { title: "Education", section: "education", parts: ["education"], list: "degrees" },
  { title: "Skills and languages", section: "skills", parts: ["skills", "languages", "certificates"] },
  { title: "Projects and achievements", section: "projects", parts: ["projects", "achievements"] },
];

const INK_BUTTON =
  "inline-flex h-[52px] items-center gap-2 rounded-md bg-[#17153B] px-6 text-body font-semibold text-[#FBF8F4] transition-colors duration-quick hover:bg-[#2E2B45] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17153B] focus-visible:ring-offset-2 focus-visible:ring-offset-primary";

/** The finished profile: the person on the left, their work on the right. Editing has its own page. */
export default function Profile() {
  const { user } = useAuth();
  const nav = useNavigate();
  const store = useProfile();
  const items = useItems(store);
  // The guide on Home opens the right window here.
  const wanted = (useLocation().state as { open?: "fill" | "share" } | null)?.open;
  const [filling, setFilling] = useState(wanted === "fill");
  const { profile: p } = store;
  if (!p) return <ProfileState failed={store.isError} retry={() => void store.refetch()} />;

  const name = user?.name || "Your profile";
  const place = [p.about.city, p.about.country].filter(Boolean).join(", ");
  const starting = needsCv(p) && !p.fill;
  const add = (part: Part) => {
    const { list, section } = EMPTY[part];
    if (list) items.add(list);
    else nav(`${EDIT}/${section}`);
  };
  const empty = (part: Part) => (
    <div className="flex flex-wrap items-center justify-between gap-x-4">
      <p className="text-body text-muted-foreground">{EMPTY[part].text}</p>
      <Button variant="ghost" className="-mx-3 px-3 text-link" onClick={() => add(part)}>
        <Plus aria-hidden /> {EMPTY[part].add}
      </Button>
    </div>
  );
  const wishes = partOf("wishes", p);

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[264px_minmax(0,1fr)] lg:gap-12">
      <aside aria-label="About me" className="space-y-6">
        <div className="flex items-center gap-4 lg:flex-col lg:items-start lg:gap-5">
          <Photo photo={p.photo} name={name} size={88} className="lg:hidden" />
          <Photo photo={p.photo} name={name} size={148} className="hidden lg:flex" />
          <div className="min-w-0 space-y-1.5 [overflow-wrap:anywhere]">
            <h1 className="text-title-lg text-foreground">{name}</h1>
            {p.about.headline && <p className="text-body-lg text-copy">{p.about.headline}</p>}
            {place && (
              <p className="flex items-center gap-2 text-body text-muted-foreground">
                <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                {place}
              </p>
            )}
            {p.wishes.start && (
              <p className="flex items-center gap-2 text-body text-muted-foreground">
                <CalendarCheck className="h-4 w-4 shrink-0" aria-hidden />
                Can start: {p.wishes.start.charAt(0).toLowerCase() + p.wishes.start.slice(1)}
              </p>
            )}
          </div>
        </div>
        <div className="space-y-2">
          <Link to={EDIT} className={cn(buttonVariants({ variant: starting || p.fill ? "secondary" : "default" }), "w-full")}>
            <Pencil aria-hidden /> Edit profile
          </Link>
          {!starting && (
            <Link to="/me/cvs/new" className={cn(buttonVariants({ variant: "secondary" }), "w-full")}>
              <FilePlus2 aria-hidden /> Make a CV
            </Link>
          )}
          {!starting && !p.fill && (
            <Button variant="ghost" className="w-full" onClick={() => setFilling(true)}>
              <FileText aria-hidden /> Fill from my CV
            </Button>
          )}
        </div>
        <Sharing store={store} profile={p} email={user?.email ?? ""} choose={wanted === "share" && !p.sharing.on} />
        {linksOf(p).length > 0 && <ProfileLinks p={p} />}
        <details open={window.matchMedia("(min-width: 1024px)").matches} className="group rounded-lg bg-secondary">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-4 text-label font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <Lock className="h-4 w-4" aria-hidden /> Contact and personal
            <ChevronRight className="ml-auto h-4 w-4 transition-transform duration-base group-open:rotate-90" aria-hidden />
          </summary>
          <div className="space-y-3 px-4 pb-4">
            <PrivateFacts p={p} email={user?.email ?? ""} shown={p.sharing.on ? p.sharing.show : undefined} />
            <div className="flex flex-wrap gap-x-4">
              <Link to={`${EDIT}/contact`} className="inline-flex min-h-8 items-center text-label font-semibold text-link underline-offset-4 hover:underline">
                Edit contact
              </Link>
              <Link to={`${EDIT}/personal`} className="inline-flex min-h-8 items-center text-label font-semibold text-link underline-offset-4 hover:underline">
                Edit personal details
              </Link>
            </div>
          </div>
        </details>
      </aside>

      <div className="min-w-0 space-y-5">
        {starting && (
          <section aria-labelledby="start" className="rounded-lg bg-primary p-6 text-primary-foreground sm:p-8">
            <h2 id="start" className="text-title-lg">
              Two ways to fill this in
            </h2>
            <p className="mb-5 mt-2 max-w-prose text-body-lg">
              Make a new CV step by step, and your profile fills in as you go. Or let us read the CV you have. You check it before anything is saved.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link to="/me/cvs/new" className={INK_BUTTON}>
                <FilePlus2 className="h-5 w-5" aria-hidden /> Make a new CV
              </Link>
              <button type="button" onClick={() => setFilling(true)} className={INK_BUTTON}>
                <FileText className="h-5 w-5" aria-hidden /> Start with my CV
              </button>
            </div>
          </section>
        )}
        {p.fill && !filling && <FillNotice fill={p.fill} onOpen={() => setFilling(true)} />}
        {p.about.summary && (
          <p className="max-w-prose whitespace-pre-line text-body-lg text-copy [overflow-wrap:anywhere]">{p.about.summary}</p>
        )}
        <section aria-labelledby="p-wishes" className="rounded-lg bg-accent p-5 sm:p-6">
          <Head id="p-wishes" title="What I'm looking for" section={wishes ? "looking-for" : null} />
          {wishes ?? empty("wishes")}
        </section>
        {GROUPS.map(({ title, section, parts, list }) => {
          const shown = parts.map((part) => [part, partOf(part, p)] as const);
          const any = shown.some(([, x]) => x);
          return (
            <section key={section} aria-labelledby={`p-${section}`} className="rounded-lg border border-border bg-card p-5 sm:p-6">
              <Head id={`p-${section}`} title={title} section={any ? section : null}>
                {any && list && (
                  <Button variant="ghost" className="px-3" aria-label={EMPTY[parts[0]].add} onClick={() => add(parts[0])}>
                    <Plus aria-hidden /> Add
                  </Button>
                )}
              </Head>
              <div className="space-y-6">
                {shown.map(([part, x]) => (
                  <div key={part} className="space-y-2">
                    {parts.length > 1 && <h3 className="font-sans text-label text-muted-foreground">{EMPTY[part].title}</h3>}
                    {x ?? empty(part)}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
        <p className="max-w-prose text-caption text-muted-foreground">
          {p.sharing.on ? "Anyone with your link can see what you chose to show." : "Only you can see your profile."} When you tailor a CV or improve its wording, AI can use your summary, work,
          education, skills and projects, without your name or contact details. It never sees the rest.
        </p>
        {(!isNew(p) || p.photo) && <ClearProfile store={store} />}
      </div>
      {items.dialog}
      {filling && <FillDialog store={store} profile={p} onClose={() => setFilling(false)} />}
    </div>
  );
}

function Head({ id, title, section, children }: { id: string; title: string; section: SectionId | null; children?: ReactNode }) {
  return (
    <div className="-mt-1.5 mb-3 flex min-h-11 items-center gap-1">
      <h2 id={id} className="mr-auto text-title-md text-foreground">
        {title}
      </h2>
      {children}
      {section && (
        <Link to={`${EDIT}/${section}`} aria-label={`Edit ${title}`} className={cn(buttonVariants({ variant: "ghost" }), "-mr-3 px-3")}>
          <Pencil aria-hidden /> Edit
        </Link>
      )}
    </div>
  );
}

function FillNotice({ fill, onOpen }: { fill: NonNullable<CandidateProfile["fill"]>; onOpen: () => void }) {
  const [title, text, button] =
    fill.status === "ready"
      ? ["We've read your CV", "Check what we found. Nothing is saved until you add it.", "Check what we found"]
      : fill.status === "failed"
        ? ["We couldn't read this CV", fill.error, "Try another CV"]
        : [fill.waiting ? "The AI is busy" : "Reading your CV…", fill.waiting ? "We'll try again on our own." : "This usually takes under a minute.", "Show"];
  return (
    <InlineAlert
      tone={fill.status === "failed" ? "error" : "info"}
      title={title}
      action={
        <Button variant={fill.status === "ready" ? "default" : "secondary"} onClick={onOpen}>
          {button}
        </Button>
      }
    >
      {text}
    </InlineAlert>
  );
}

function ClearProfile({ store }: { store: ReturnType<typeof useProfile> }) {
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const clear = useMutation({
    mutationFn: async () => {
      await api.clearProfile();
      return api.myProfile();
    },
    onSuccess: async (now) => {
      await store.show(now);
      setAsking(false);
      toast({ tone: "success", message: "Your profile is empty." });
    },
  });
  return (
    <>
      <Button variant="quiet-danger" className="-ml-3 px-3" onClick={() => setAsking(true)}>
        Clear my profile
      </Button>
      {asking && (
        <Dialog
          title="Clear your whole profile?"
          onClose={() => !clear.isPending && setAsking(false)}
          footer={
            <>
              <Button variant="secondary" disabled={clear.isPending} onClick={() => setAsking(false)}>
                Keep it
              </Button>
              <Button variant="danger" loading={clear.isPending} onClick={() => clear.mutate()}>
                Clear my profile
              </Button>
            </>
          }
        >
          <p className="text-body text-copy">Everything in it goes, including your photo, and your public link stops working. This can&apos;t be undone. Your CVs stay.</p>
          {clear.isError && (
            <p role="alert" className="text-body text-danger">
              {errorText(clear.error)}
            </p>
          )}
        </Dialog>
      )}
    </>
  );
}
