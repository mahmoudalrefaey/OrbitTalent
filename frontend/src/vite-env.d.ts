/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
  /** API origin (no trailing slash). Empty: same origin, via the Vite dev proxy. */
  readonly VITE_API_URL?: string;
  /** Google "Web" client ID. Empty: no Google button anywhere. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** Cloudflare Turnstile site key. Empty: no "are you human?" check. */
  readonly VITE_TURNSTILE_SITE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
