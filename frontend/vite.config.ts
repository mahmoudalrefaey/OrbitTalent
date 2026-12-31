/// <reference types="vitest/config" />
import { createHash } from "node:crypto";
import { fileURLToPath, URL } from "node:url";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/** Where built files go. Cloudflare Pages answers a missing file here with this folder's
 *  404.html; anywhere else it answers with the app, so its pages open. Not "assets": until
 *  2026-12-29 a missing file there came back as the app and was kept by browsers for a year. */
const BUILT = "static";

/** Writes dist/_headers (Cloudflare Pages) with a CSP built from this build's own inline
 *  scripts and the Supabase and API origins it talks to (audit SEC-11). Google's sign-in
 *  addresses are added only when the build has a client ID:
 *  https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid#content_security_policy
 *  and Cloudflare's "are you human?" check only when it has a site key:
 *  https://developers.cloudflare.com/turnstile/reference/content-security-policy/ */
function securityHeaders(env: Record<string, string>): Plugin {
  return {
    name: "orbittalent-security-headers",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const page = bundle["index.html"];
      const html = page?.type === "asset" ? String(page.source) : "";
      if (!html) this.error("index.html was not in the bundle; can't hash its inline scripts.");
      // Browsers read Windows line endings as \n before they check the hash, so hash it that way too.
      const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
        (m) => `'sha256-${createHash("sha256").update(m[1].replace(/\r\n/g, "\n")).digest("base64")}'`,
      );
      const origins = [env.VITE_SUPABASE_URL, env.VITE_API_URL]
        .filter(Boolean)
        .map((u) => new URL(u).origin);
      const google = env.VITE_GOOGLE_CLIENT_ID ? "https://accounts.google.com/gsi/" : "";
      const human = env.VITE_TURNSTILE_SITE_KEY ? "https://challenges.cloudflare.com" : "";
      const frames = [google, human].filter(Boolean);
      const csp = [
        "default-src 'self'",
        `script-src 'self' ${[...hashes, google && `${google}client`, human].filter(Boolean).join(" ")}`.trim(),
        `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com ${google && `${google}style`}`.trim(),
        "font-src 'self' https://fonts.gstatic.com",
        "img-src 'self' data: blob:",
        `connect-src 'self' ${[...origins, google].join(" ")}`.trim(),
        ...(frames.length ? [`frame-src ${frames.join(" ")}`] : []),
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join("; ");
      this.emitFile({
        type: "asset",
        fileName: "_headers",
        source: [
          "/*",
          `  Content-Security-Policy: ${csp}`,
          "  X-Content-Type-Options: nosniff",
          "  X-Frame-Options: DENY",
          "  Referrer-Policy: strict-origin-when-cross-origin",
          "  Permissions-Policy: camera=(), microphone=(), geolocation=()",
          "",
          // Shared profiles are for people who were given the link.
          "/p/*",
          "  X-Robots-Tag: noindex, nofollow",
          "",
          `/${BUILT}/*`,
          "  Cache-Control: public, max-age=31536000, immutable",
          "",
        ].join("\n"),
      });
      this.emitFile({
        type: "asset",
        fileName: `${BUILT}/404.html`,
        source: '<!doctype html><html lang="en"><title>Not found</title><p>This file isn\'t here.</p></html>\n',
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    plugins: [react(), securityHeaders(env)],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    build: {
      assetsDir: BUILT,
      rolldownOptions: {
        output: {
          // Big libraries change rarely: own chunks so a redeploy doesn't re-download them.
          codeSplitting: {
            groups: [
              { name: "supabase", test: /node_modules[\\/]@supabase[\\/]/, priority: 30 },
              { name: "motion", test: /node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/, priority: 20 },
              {
                name: "react",
                test: /node_modules[\\/](react|react-dom|react-router|scheduler|@tanstack)[\\/]/,
                priority: 10,
              },
            ],
          },
        },
      },
    },
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      include: ["src/**/*.test.{ts,tsx}"],
      restoreMocks: true,
      unstubGlobals: true,
      // Never talk to a real Supabase project from unit tests.
      env: {
        VITE_SUPABASE_URL: "http://supabase.test",
        VITE_SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
        VITE_API_URL: "",
      },
      coverage: {
        provider: "v8",
        include: ["src/**/*.{ts,tsx}"],
        exclude: ["src/**/*.test.{ts,tsx}", "src/test/**", "src/api/schema.d.ts", "src/main.tsx"],
      },
    },
    server: {
      port: 5173,
      // Google's sign-in button asks for this on http://localhost only.
      headers: { "Referrer-Policy": "no-referrer-when-downgrade" },
      // Dev: proxy /api to the FastAPI backend (its routes already start with /api).
      proxy: {
        "/api": { target: "http://localhost:8000", changeOrigin: true },
      },
    },
  };
});
