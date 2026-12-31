import { useEffect, useRef, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { useTheme, type ThemeChoice } from "@/components/theme-provider";
import { LAYOUTS, setLayout, useLayout, useWide, type Layout } from "@/lib/prefs";
import { cn } from "@/lib/utils";

const THEMES: { value: ThemeChoice; label: string; icon: LucideIcon }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "Match my device", icon: Monitor },
];
export const LAYOUT_NAMES: Record<Layout, string> = {
  slim: "Slim side",
  top: "Top bar",
  floating: "Floating bar",
  side: "Side menu",
};

export function useAppearanceGist(): string {
  const { choice } = useTheme();
  const layout = LAYOUT_NAMES[useLayout()].toLowerCase();
  const colours = THEMES.find((t) => t.value === choice)!.label;
  return useWide() ? `${colours}, ${layout}` : colours;
}

// Settings is drawn again when the layout changes. The keyboard stays on the choice just made.
let keepFocus = false;
function takeFocus(): boolean {
  const was = keepFocus;
  keepFocus = false;
  return was;
}
function saveFocus() {
  keepFocus = true;
}

export function Appearance({ base }: { base: string }) {
  const { choice, setChoice } = useTheme();
  const layout = useLayout();
  const wide = useWide();
  const nav = useNavigate();
  const layouts = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (takeFocus()) layouts.current?.querySelector<HTMLElement>("input:checked")?.focus({ preventScroll: true });
  }, [layout]);

  function choose(l: Layout) {
    saveFocus();
    // Every layout opens at this section, so the choice stays in view.
    nav(`${base}/appearance`, { replace: true });
    setLayout(l);
  }

  return (
    <div className="space-y-6">
      <div role="radiogroup" aria-labelledby="colours-h">
        <p id="colours-h" className="mb-2 text-label font-semibold text-foreground">Colours</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {THEMES.map((t) => (
            <Choice key={t.value} name="theme" value={t.value} on={choice === t.value} pick={() => setChoice(t.value)} className="flex min-h-11 items-center gap-2 px-3">
              <t.icon className="h-4 w-4" aria-hidden /> {t.label}
            </Choice>
          ))}
        </div>
      </div>
      {/* On phones and small tablets the menu is always at the bottom, so there is nothing to choose. */}
      {wide && (
        <div role="radiogroup" aria-labelledby="layout-h" aria-describedby="layout-hint" ref={layouts}>
          <p id="layout-h" className="mb-2 text-label font-semibold text-foreground">Layout</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {LAYOUTS.map((l) => (
              <Choice key={l} name="layout" value={l} on={layout === l} pick={() => choose(l)} className="block space-y-2 p-2">
                <Picture of={l} />
                <span className="block px-0.5">{LAYOUT_NAMES[l]}</span>
              </Choice>
            ))}
          </div>
          <p id="layout-hint" className="mt-2 text-caption text-muted-foreground">
            Changes the menu and how Settings looks.
          </p>
        </div>
      )}
    </div>
  );
}

function Choice({ name, value, on, pick, className, children }: { name: string; value: string; on: boolean; pick: () => void; className: string; children: ReactNode }) {
  return (
    <label
      className={cn(
        "relative cursor-pointer rounded-md border text-label transition-colors duration-quick focus-within:ring-2 focus-within:ring-ring",
        on ? "border-primary bg-primary-tint font-semibold text-primary-tint-foreground" : "border-border text-foreground hover:bg-secondary",
        className
      )}
    >
      <input type="radio" name={name} value={value} checked={on} onChange={pick} className="sr-only" />
      {children}
    </label>
  );
}

/** A small picture of a layout, in the page's own colours. */
function Picture({ of }: { of: Layout }) {
  const line = "fill-input", soft = "fill-border", here = "fill-primary", card = "fill-card";
  return (
    <svg viewBox="0 0 120 76" className="w-full rounded-sm border border-border bg-background" aria-hidden>
      {of === "side" && (
        <>
          <rect width="34" height="76" className={card} />
          <rect x="34" width="1" height="76" className={soft} />
          {[14, 25, 36, 47].map((y, i) => <rect key={y} x="7" y={y} width="20" height="5" rx="2.5" className={i ? line : here} />)}
          <rect x="43" y="12" width="34" height="6" rx="3" className={line} />
          <rect x="43" y="25" width="69" height="18" rx="4" className={soft} />
          <rect x="43" y="48" width="69" height="18" rx="4" className={soft} />
        </>
      )}
      {of === "top" && (
        <>
          <rect width="120" height="15" className={card} />
          <rect y="15" width="120" height="1" className={soft} />
          {[30, 48, 66, 84].map((x, i) => <rect key={x} x={x} y="5" width="13" height="5" rx="2.5" className={i ? line : here} />)}
          <circle cx="112" cy="7.5" r="3.5" className={line} />
          <rect x="25" y="24" width="70" height="19" rx="4" className={soft} />
          <rect x="25" y="48" width="70" height="19" rx="4" className={soft} />
        </>
      )}
      {of === "slim" && (
        <>
          <rect width="18" height="76" className="fill-[#17153B] dark:fill-[#2E2A45]" />
          {[14, 26, 38, 50].map((y, i) => <circle key={y} cx="9" cy={y + 3} r="3.5" className={i ? "fill-[#8B88A6]" : here} />)}
          <rect x="27" y="12" width="84" height="22" rx="4" className={soft} />
          <rect x="27" y="39" width="39" height="26" rx="4" className={soft} />
          <rect x="71" y="39" width="40" height="26" rx="4" className={soft} />
        </>
      )}
      {of === "floating" && (
        <>
          <rect x="28" y="6" width="64" height="13" rx="6.5" className="fill-card stroke-input" />
          <rect x="31" y="9" width="15" height="7" rx="3.5" className="fill-foreground" />
          {[52, 65, 78].map((x) => <rect key={x} x={x} y="10.5" width="9" height="4" rx="2" className={line} />)}
          {[29, 39, 49, 59].map((y) => (
            <g key={y}>
              <rect x="22" y={y} width="30" height="4" rx="2" className={line} />
              <rect x="84" y={y} width="14" height="4" rx="2" className={soft} />
            </g>
          ))}
        </>
      )}
    </svg>
  );
}
