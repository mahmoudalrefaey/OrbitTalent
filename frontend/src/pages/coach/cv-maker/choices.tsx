import { useId, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { CvChoices, CvMaker } from "@/api/client";
import { Button } from "@/components/ui/button";
import { RadioCards } from "@/components/ui/choice";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { COLOURS, CONTACT, DESIGNS, PARTS, PERSONAL, picture } from "./model";

type Item = CvMaker["contact"][number];

/** Everything someone can choose for a CV. Each change shows on the preview straight away. */
export function Choices({ maker, value, onChange }: { maker: CvMaker; value: CvChoices; onChange: (next: CvChoices) => void }) {
  const set = (change: Partial<CvChoices>) => onChange({ ...value, ...change });
  const off = (id: string) => value.hide.includes(id);
  const turn = (id: string, on: boolean) => set({ hide: on ? value.hide.filter((h) => h !== id) : [...value.hide, id] });

  return (
    <div className="space-y-9">
      <Designs value={value} onChange={(design) => set({ design })} />
      <RadioCards
        label="Language"
        options={[
          ["en", "English"],
          ["ar", "العربية (Arabic)"],
        ]}
        value={value.lang}
        onChange={(lang) => set({ lang: lang || "en" })}
        hint="This changes the titles, the dates and the direction. We don't translate: your own words stay as you wrote them."
      />
      <Colours value={value.colour} onChange={(colour) => set({ colour })} />

      <Group title="What to include">
        {maker.parts.map((part) => (
          <PartRow key={part.id} id={part.id} items={part.items} off={off} turn={turn} />
        ))}
      </Group>

      <Group title="Contact details" note="Your name and email are always there.">
        {maker.contact.map((c) => (
          <Row key={c.id} label={CONTACT[c.id] ?? c.id} note={c.title} on={!off(c.id)} onChange={(on) => turn(c.id, on)} />
        ))}
      </Group>

      {maker.personal.length > 0 && (
        <Group title="Personal details" note="Off unless you switch them on. Add one only if the employer asks for it.">
          {maker.personal.map((f) => {
            const id = f.id as CvChoices["personal"][number];
            return (
              <Row
                key={id}
                label={PERSONAL[id]}
                note={f.title}
                on={value.personal.includes(id)}
                onChange={(on) => set({ personal: on ? [...value.personal, id] : value.personal.filter((p) => p !== id) })}
              />
            );
          })}
        </Group>
      )}
    </div>
  );
}

function Designs({ value, onChange }: { value: CvChoices; onChange: (design: CvChoices["design"]) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-3 text-label text-foreground">Design</legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3">
        {DESIGNS.map(({ id, title, note }) => {
          const on = value.design === id;
          return (
            <label key={id} className="group cursor-pointer">
              <input type="radio" name={name} checked={on} onChange={() => onChange(id)} className="peer sr-only" />
              <span
                className={cn(
                  "relative block overflow-hidden rounded-md border bg-white transition-shadow duration-quick peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background",
                  on ? "border-foreground shadow-[0_0_0_2px_hsl(var(--foreground))]" : "border-input group-hover:border-foreground/60"
                )}
              >
                <img src={picture(id, value.lang)} alt="" width={360} height={509} className="block h-auto w-full" />
                {on && (
                  <span aria-hidden className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-foreground text-background">
                    <Check className="h-4 w-4" strokeWidth={2.75} />
                  </span>
                )}
              </span>
              <span className="mt-2 block text-label font-semibold text-foreground">{title}</span>
              <span className="block text-caption text-muted-foreground">{note}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function Colours({ value, onChange }: { value: CvChoices["colour"]; onChange: (colour: CvChoices["colour"]) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2 text-label text-foreground">Colour</legend>
      <div className="flex flex-wrap gap-x-1 gap-y-2">
        {COLOURS.map(([id, title, code]) => (
          <label key={id} className="flex min-w-[60px] cursor-pointer flex-col items-center gap-1.5 text-caption text-copy">
            <input type="radio" name={name} checked={value === id} onChange={() => onChange(id)} className="peer sr-only" />
            <span
              aria-hidden
              className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-transparent transition-colors duration-quick peer-checked:border-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background"
            >
              {/* A light edge, so the dark ones show on a dark page. */}
              <span className="flex h-8 w-8 items-center justify-center rounded-full text-white ring-1 ring-foreground/25" style={{ background: code }}>
                {value === id && <Check className="h-4 w-4" strokeWidth={3} />}
              </span>
            </span>
            {title}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="font-sans text-label text-foreground">
        {title}
      </h2>
      {note && <p className="mt-0.5 text-caption text-muted-foreground">{note}</p>}
      <ul className="mt-1 divide-y divide-border">{children}</ul>
    </section>
  );
}

function Row({ label, note, on, onChange, children }: { label: string; note?: string; on: boolean; onChange: (on: boolean) => void; children?: ReactNode }) {
  const id = useId();
  return (
    <li>
      <div className="flex min-h-12 items-center gap-4 py-1.5">
        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
          <span className="block text-body text-foreground">{label}</span>
          {note && <span className="block truncate text-caption text-muted-foreground">{note}</span>}
        </label>
        <Switch id={id} aria-label={label} checked={on} onCheckedChange={onChange} />
      </div>
      {children}
    </li>
  );
}

/** A part of the profile. One with several items can be opened to leave some of them out. */
function PartRow({ id, items, off, turn }: { id: string; items: Item[]; off: (id: string) => boolean; turn: (id: string, on: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const list = useId();
  const on = !off(id);
  const title = PARTS[id] ?? id;
  const chosen = items.filter((i) => !off(i.id)).length;
  const count = chosen === items.length ? (chosen === 2 ? "Both included" : `All ${chosen} included`) : `${chosen} of ${items.length} included`;
  return (
    <Row label={title} on={on} onChange={(next) => turn(id, next)}>
      {on && items.length > 1 && (
        <div className="-mt-1.5 pb-2">
          <Button
            variant="ghost"
            className="-ml-3 px-3 text-link"
            aria-expanded={open}
            aria-controls={list}
            aria-label={`${title}: ${count}. Choose which to include`}
            onClick={() => setOpen(!open)}
          >
            {count}
            <ChevronDown aria-hidden className={cn("transition-transform duration-base", open && "rotate-180")} />
          </Button>
          <ul id={list} hidden={!open} className="space-y-0.5">
            {items.map((item) => (
              <li key={item.id}>
                <label className="-mx-2 flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-2 py-2 hover:bg-secondary">
                  <input
                    type="checkbox"
                    checked={!off(item.id)}
                    onChange={(e) => turn(item.id, e.target.checked)}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  />
                  <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="block text-body text-foreground">{item.title}</span>
                    {item.note && <span className="block text-caption text-muted-foreground">{item.note}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Row>
  );
}
