import { defineConfig, devices } from "@playwright/test";
import { E2E_PORT as PORT, GOOGLE_CLIENT_ID, SUPABASE_URL, TURNSTILE_SITE_KEY } from "./e2e/support/env";

/**
 * End-to-end tests run the production build in a real browser. Supabase auth and the
 * Orbit Talent API are mocked at the network layer (e2e/support/backend.ts), so no
 * backend, database or Gemini key is needed and the suite runs the same in CI.
 */
// CI installs Playwright's own Chromium. Locally the installed Google Chrome is used, so
// nothing has to be downloaded; set PW_BUNDLED_CHROMIUM=1 to use Playwright's build instead.
const channel = process.env.CI || process.env.PW_BUNDLED_CHROMIUM ? undefined : "chrome";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel }, grepInvert: /@mobile/ },
    // Phone width: the bottom tab bar replaces the sidebar.
    { name: "mobile", use: { ...devices["Pixel 7"], channel }, grep: /@mobile/ },
  ],
  webServer: {
    // A separate output folder and port, so a normal `npm run dev`/`build` is never touched.
    command: `npx vite build --outDir dist-e2e --emptyOutDir && npx vite preview --outDir dist-e2e --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Real environment variables beat .env files, so a local .env.local can't leak in.
    env: {
      VITE_SUPABASE_URL: SUPABASE_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: "e2e-publishable-key",
      VITE_API_URL: "",
      VITE_GOOGLE_CLIENT_ID: GOOGLE_CLIENT_ID,
      VITE_TURNSTILE_SITE_KEY: TURNSTILE_SITE_KEY,
    },
  },
});
