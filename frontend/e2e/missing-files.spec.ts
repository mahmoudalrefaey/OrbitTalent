import { existsSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { seriousA11yProblems } from "./support/a11y";
import { expect, test } from "./support/backend";

/**
 * While a new version is being published, a page can ask for a file that isn't there (yet, or
 * any more). See "After publishing" in deploy/README.md.
 */
const privacy = (page: Page) => page.getByRole("heading", { name: "Privacy at Orbit Talent" });
const problem = (page: Page) => page.getByRole("heading", { name: "This page didn't load" });

/** Answers 404 for a file, as Cloudflare does, the first `times` times. Counts the requests. */
async function missing(page: Page, file: RegExp, times: number) {
  const seen = { requests: 0, stop: false };
  await page.route(file, (r) =>
    ++seen.requests > times || seen.stop ? r.fallback() : r.fulfill({ status: 404, contentType: "text/html", body: "Not found" })
  );
  return seen;
}

for (const [what, file] of [
  ["a page's own file", /static\/Privacy-/],
  ["the main script", /static\/index-.*\.js/],
  ["the stylesheet", /static\/index-.*\.css/],
] as const) {
  test(`when ${what} is missing for a moment, the page reloads by itself`, async ({ page, backend: _ }) => {
    const seen = await missing(page, file, 1);
    await page.goto("/privacy");
    await expect(privacy(page)).toBeVisible();
    await expect(page.locator("body")).toHaveCSS("margin", "0px"); // The styles are there too.
    expect(seen.requests).toBeGreaterThan(1);
  });
}

test("moving to a page whose file is gone opens it after one reload", async ({ page, backend: _ }) => {
  await page.goto("/");
  const seen = await missing(page, /static\/Privacy-/, 1);
  await page.locator('footer a[href="/privacy"]').click();
  await expect(privacy(page)).toBeVisible();
  expect(seen.requests).toBe(2);
  await expect(problem(page)).toHaveCount(0);
});

test("if the file stays missing, it says so once instead of reloading forever", async ({ page, backend: _ }) => {
  let loads = 0;
  page.on("load", () => loads++);
  const seen = await missing(page, /static\/Privacy-/, Infinity);
  await page.goto("/privacy");
  await expect(problem(page)).toBeVisible();
  await page.waitForTimeout(1500);
  expect(loads).toBeLessThanOrEqual(2);
  expect(await seriousA11yProblems(page)).toEqual([]);

  seen.stop = true;
  await page.getByRole("button", { name: "Reload the page" }).click();
  await expect(privacy(page)).toBeVisible();
});

test("Cloudflare answers 404 for missing files, and still opens every page", () => {
  expect(existsSync("dist-e2e/static/404.html")).toBe(true);
  // At the top it would replace every page of the app with "not found".
  expect(existsSync("dist-e2e/404.html")).toBe(false);
  expect(readFileSync("dist-e2e/_headers", "utf8")).toContain("\n/static/*\n  Cache-Control: public, max-age=31536000, immutable\n");
});
