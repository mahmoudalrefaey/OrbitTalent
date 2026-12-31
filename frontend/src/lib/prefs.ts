import { useSyncExternalStore } from "react";

/** Per-viewer display preferences kept in localStorage: they belong to this device. */
function stored(key: string) {
  const listeners = new Set<() => void>();
  // Used when storage is unavailable: the choice then lasts for this page view only.
  let unsaved: string | null = null;

  function read(): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return unsaved;
    }
  }
  function write(value: string | null) {
    unsaved = value;
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      /* kept in `unsaved` */
    }
    listeners.forEach((l) => l());
  }
  function subscribe(l: () => void) {
    listeners.add(l);
    const onStorage = (e: StorageEvent) => e.key === key && l();
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(l);
      window.removeEventListener("storage", onStorage);
    };
  }
  return { read, write, use: () => useSyncExternalStore(subscribe, read, () => null) };
}

/**
 * Whether internal scoring data (cascade tier, model cost, cache hits) is visible. It is OFF by
 * default: recruiters see people and reasons, not infrastructure. There is no admin role in the
 * API yet, so this is a personal preference in Settings rather than a permission.
 */
const scoring = stored("orbittalent-show-scoring-details");
export const setScoringDetails = (on: boolean) => scoring.write(on ? "1" : null);
export const useScoringDetails = () => scoring.use() === "1";

/** Where the menu is on a computer, and how Settings is arranged with it. The first one is
 *  what people get until they choose. */
export const LAYOUTS = ["top", "slim", "floating", "side"] as const;
export type Layout = (typeof LAYOUTS)[number];
const layout = stored("orbittalent-layout");
export const setLayout = (l: Layout) => layout.write(l);
export function useLayout(): Layout {
  const saved = layout.use();
  return LAYOUTS.find((l) => l === saved) ?? LAYOUTS[0];
}

/** Tailwind's `lg`: from here the menu is where the layout puts it. Below, it's at the bottom. */
const WIDE = "(min-width: 1024px)";
function onWidth(l: () => void) {
  const screen = window.matchMedia(WIDE);
  screen.addEventListener("change", l);
  return () => screen.removeEventListener("change", l);
}
export const useWide = () => useSyncExternalStore(onWidth, () => window.matchMedia(WIDE).matches, () => true);

/** The layout Settings is arranged for. Phones have no choice of layout, so they always get
 *  Floating bar's rows, whatever was saved. */
export function useArrangement(): Layout {
  const layout = useLayout();
  return useWide() ? layout : "floating";
}

/** The categories someone folded away in Settings. */
const folded = stored("orbittalent-settings-folded");
const names = (saved: string | null) => (saved ? saved.split(",") : []);
export const useFolded = () => names(folded.use());
export function setFolded(category: string, on: boolean) {
  const others = names(folded.read()).filter((c) => c !== category);
  const next = on ? [...others, category] : others;
  folded.write(next.length ? next.join(",") : null);
}
