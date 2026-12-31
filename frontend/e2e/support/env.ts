/** Shared by playwright.config.ts (to build the app) and the mock backend (to answer it). */
// E2E_PORT in the environment lets two working folders run their tests side by side.
export const E2E_PORT = Number(process.env.E2E_PORT ?? 4174);
export const SUPABASE_URL = "http://supabase.e2e.test";
export const GOOGLE_CLIENT_ID = "e2e.apps.googleusercontent.com";
export const TURNSTILE_SITE_KEY = "e2e-turnstile-site-key";
