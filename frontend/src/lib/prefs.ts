import { useSyncExternalStore } from "react";

/**
 * Per-viewer display preferences kept in localStorage.
 *
 * `scoringDetails` controls whether internal scoring data (cascade tier, model
 * cost, cache hits) is visible. It is OFF by default: recruiters see people and
 * reasons, not infrastructure. There is no admin role in the API yet, so this is
 * a personal preference in Settings rather than a permission.
 */
const KEY = "orbittalent-show-scoring-details";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setScoringDetails(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: preference lasts for this page view only */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => e.key === KEY && l();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function useScoringDetails(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
