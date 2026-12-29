/**
 * Google's own sign-in button (Google Identity Services).
 * https://developers.google.com/identity/gsi/web/reference/js-reference
 */
const SCRIPT = "https://accounts.google.com/gsi/client?hl=en"; // The site is in English.

/** Public. Without it, the site has no Google button and never contacts Google's sign-in. */
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "";

export interface GoogleButtonOptions {
  type: "standard";
  text: "signin_with" | "signup_with" | "continue_with";
  theme: "outline" | "outline_dark";
  size: "large";
  /** Pixels, 400 at most. */
  width: number;
  locale: string;
}

interface GoogleId {
  initialize(config: {
    client_id: string;
    nonce: string;
    callback: (answer: { credential: string }) => void;
  }): void;
  renderButton(parent: HTMLElement, options: GoogleButtonOptions): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let script: Promise<GoogleId> | undefined;

/** Loads Google's script once. Rejects when something blocks it, such as an ad blocker. */
export function loadGoogle(): Promise<GoogleId> {
  script ??= new Promise<GoogleId>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = SCRIPT;
    el.async = true;
    el.onload = () => {
      if (window.google) resolve(window.google.accounts.id);
      else reject(new Error("Google's sign-in script loaded without its sign-in part."));
    };
    el.onerror = () => {
      el.remove();
      script = undefined; // The next page can try again.
      reject(new Error("Google's sign-in script couldn't load."));
    };
    document.head.append(el);
  });
  return script;
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * A one-time code, so a stolen Google answer can't be used again. Google puts the hash in its
 * answer, and Supabase checks it against the code itself.
 */
export async function oneTimeCode(): Promise<{ code: string; hash: string }> {
  const code = hex(crypto.getRandomValues(new Uint8Array(32)));
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return { code, hash: hex(new Uint8Array(hash)) };
}

/**
 * True inside another app's own browser, such as LinkedIn's. Google refuses to sign people in
 * there: https://developers.googleblog.com/en/modernizing-oauth-interactions-in-native-apps-for-better-usability-and-security/
 */
export function inAppBrowser(userAgent = navigator.userAgent): boolean {
  const named = /LinkedInApp|FBAN|FBAV|FB_IAB|Instagram|Twitter|TikTok|musical_ly|Bytedance|Snapchat|\bLine\/|; wv\)/i;
  // Real browsers on iPhone and iPad all say "Safari"; an app's built-in one doesn't.
  const appOnApple = /iPhone|iPad|iPod/.test(userAgent) && !/Safari\//.test(userAgent);
  return named.test(userAgent) || appOnApple;
}
