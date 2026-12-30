import { useId, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/misc";
import { tidy } from "@/lib/details";

interface Props {
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  hint?: string;
  placeholder?: string;
  maxLength?: number;
  /** Several can be typed at once, with commas between them. */
  commas?: boolean;
  error?: string;
  /** Shown before each entry. */
  icon?: (value: string) => ReactNode;
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** A short list the person builds by typing. What's typed counts straight away, so saving never
 *  loses it; Enter turns it into a chip and makes room for the next one. */
export function TagField({ label, value, onChange, hint, placeholder, maxLength = 120, commas, icon, error }: Props) {
  const id = useId();
  const [chips, setChips] = useState(value);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(value);

  // The list changed outside this field, for example by filling from a CV.
  if (!same(value, sent)) {
    setSent(value);
    setChips(value);
    setText("");
  }

  function update(nextChips: string[], nextText: string) {
    const all = [...nextChips];
    for (const t of (commas ? nextText.split(",") : [nextText]).map(tidy))
      if (t && !all.some((x) => x.toLowerCase() === t.toLowerCase())) all.push(t);
    setChips(nextChips);
    setText(nextText);
    setSent(all);
    onChange(all);
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {chips.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={label}>
          {chips.map((v) => (
            <li
              key={v}
              className="inline-flex max-w-full items-center gap-1 rounded-sm bg-secondary py-0.5 pl-2 pr-0.5 text-caption font-medium text-foreground"
            >
              {icon?.(v)}
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">{v}</span>
              <button
                type="button"
                aria-label={`Remove ${v}`}
                onClick={() => update(chips.filter((x) => x !== v), text)}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Input
        id={id}
        value={text}
        placeholder={placeholder}
        maxLength={commas ? undefined : maxLength}
        aria-describedby={`${id}-help`}
        aria-invalid={!!error}
        onChange={(e) => update(chips, e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && text.trim()) {
            e.preventDefault();
            setChips(value);
            setText("");
          }
        }}
      />
      <p id={`${id}-help`} role={error ? "alert" : undefined} className={`text-xs [overflow-wrap:anywhere] ${error ? "text-danger" : "text-muted-foreground"}`}>
        {error || (hint ?? "Press Enter to add each one.")}
      </p>
    </div>
  );
}
