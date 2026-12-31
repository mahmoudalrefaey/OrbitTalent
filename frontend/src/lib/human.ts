/**
 * The "are you human?" check (Cloudflare Turnstile). It runs just before an email address or a
 * password goes to our sign-in service, which turns away anyone without its answer. Almost
 * nobody notices: only when it isn't sure does it show a box to tick.
 * https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/
 */
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** Public. Without it there is no check, and nothing is loaded from Cloudflare. */
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "";
/** The privacy page mentions the check only while it's on. */
export const HUMAN_CHECK = SITE_KEY !== "";

/** With no answer and no box to tick after this long, something is blocking it. */
const PATIENCE_MS = 30_000;

const BLOCKED =
  "We couldn't check that you're human. Turn off any ad blocker for this page, check your connection and try again.";
const NOT_TICKED = "Tick the box to show that you're human, then try again.";

interface Turnstile {
  render(
    place: HTMLElement,
    options: {
      sitekey: string;
      appearance: "interaction-only";
      theme: "light" | "dark";
      language: string;
      retry: "never";
      callback: (token: string) => void;
      "error-callback": () => boolean;
      "timeout-callback": () => void;
      "before-interactive-callback": () => void;
    }
  ): string | undefined;
  remove(widget: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let script: Promise<Turnstile> | undefined;

function load(): Promise<Turnstile> {
  script ??= new Promise<Turnstile>((resolve, reject) => {
    const el = document.createElement("script");
    const fail = () => {
      el.remove();
      script = undefined; // The next attempt can try again.
      reject(new Error(BLOCKED));
    };
    el.src = SCRIPT;
    el.async = true;
    el.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    el.onerror = fail;
    document.head.append(el);
  });
  return script;
}

/** The answer to send along. Each one works once, so ask again for every request. */
export async function humanToken(): Promise<string | undefined> {
  if (!SITE_KEY) return undefined;
  const turnstile = await load();

  // Open but out of sight, because the check can't run in something that isn't displayed.
  // Setting the attribute, unlike show(), leaves the focus where it is.
  const box = document.createElement("dialog");
  box.setAttribute("open", "");
  box.setAttribute("aria-hidden", "true");
  box.setAttribute("aria-label", "Check that you're human");
  box.className =
    "pointer-events-none fixed inset-0 m-auto h-fit w-fit rounded-xl border border-border bg-card p-6 text-foreground opacity-0 shadow-modal backdrop:bg-[#17153B]/40 dark:backdrop:bg-black/60";
  const title = document.createElement("p");
  title.className = "mb-4 text-sm font-medium";
  title.textContent = "One quick check that you're human";
  const place = document.createElement("div");
  box.append(title, place);
  document.body.append(box);

  let widget: string | undefined;
  let timer: number | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      const fail = (why: string) => reject(new Error(why));
      timer = window.setTimeout(() => fail(BLOCKED), PATIENCE_MS);
      box.addEventListener("cancel", () => fail(NOT_TICKED)); // They pressed Escape.
      widget = turnstile.render(place, {
        sitekey: SITE_KEY,
        appearance: "interaction-only",
        theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
        language: "en",
        retry: "never",
        callback: resolve,
        "error-callback": () => {
          fail(BLOCKED);
          return true; // Handled: Turnstile needn't report it as well.
        },
        "timeout-callback": () => fail(NOT_TICKED),
        "before-interactive-callback": () => {
          window.clearTimeout(timer);
          box.removeAttribute("open");
          box.removeAttribute("aria-hidden");
          box.classList.remove("pointer-events-none", "opacity-0");
          box.showModal();
        },
      });
    });
  } finally {
    window.clearTimeout(timer);
    if (widget) turnstile.remove(widget);
    box.remove();
  }
}
