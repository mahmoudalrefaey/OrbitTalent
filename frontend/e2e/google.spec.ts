import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { JOB_SEEKER, PASSWORD, RECRUITER, expect, test } from "./support/backend";

const AGREEMENT = /I'm 18 or older, and I agree that Orbit Talent stores my CV in Ireland/;
/** The button people can press: Google's own, or the one that first asks for the tick. */
const google = (page: Page) =>
  page.getByRole("button", { name: /with Google$/ }).and(page.locator(":not([inert] *)"));

/** Every address the page showed, to catch a flash of the wrong one. */
function visited(page: Page): string[] {
  const paths: string[] = [];
  page.on("framenavigated", (f) => f === page.mainFrame() && paths.push(new URL(f.url()).pathname));
  return paths;
}

test.describe("signing up with Google", () => {
  test("a job hunter ticks the box, then lands in the CV coach", async ({ page, backend }) => {
    const paths = visited(page);
    await page.goto("/signup?as=candidate");
    await google(page).click();
    await expect(page.getByText("Tick this box to continue.")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: AGREEMENT })).toBeFocused();
    expect(backend.signedIn).toBeNull();

    await page.getByRole("checkbox", { name: AGREEMENT }).check();
    await google(page).click();
    await expect(page.getByRole("heading", { name: "My CVs" })).toBeVisible();
    expect(backend.accountTypeChoices).toEqual([{ account_type: "candidate", cv_consent: "2026-12-29" }]);
    expect(new Set(paths)).toEqual(new Set(["/signup", "/me"]));
  });

  test("a hiring team starts straight away, on the first-role page", async ({ page, backend }) => {
    const paths = visited(page);
    await page.goto("/signup");
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await google(page).click();
    await expect(page).toHaveURL("/onboarding");
    expect(backend.accountTypeChoices).toEqual([{ account_type: "hr" }]);
    expect(new Set(paths)).toEqual(new Set(["/signup", "/onboarding"]));
  });

  test("an email that already has a hiring account opens that account, and says so", async ({ page, backend }) => {
    backend.google = RECRUITER;
    await page.goto("/signup?as=candidate");
    await page.getByRole("checkbox", { name: AGREEMENT }).check();
    await google(page).click();
    await expect(page).toHaveURL("/app");
    await expect(page.getByText("This email already has a hiring account, so we signed you in there.")).toBeVisible();
    expect(backend.accountTypeChoices).toEqual([]);
  });
});

test.describe("signing in with Google", () => {
  test("someone with an account goes straight to it", async ({ page, backend }) => {
    backend.google = JOB_SEEKER;
    await page.goto("/signin");
    await google(page).click();
    await expect(page).toHaveURL("/me");
    expect(backend.accountTypeChoices).toEqual([]);
  });

  test("a new person is asked which side they're on, and job hunters tick the box", async ({ page, backend }) => {
    await page.goto("/signin");
    await google(page).click();
    await expect(page).toHaveURL("/welcome");
    const hunting = page.getByRole("button", { name: "Continue as a job hunter" });
    await hunting.click();
    await expect(page.getByText("Tick this box to continue.")).toBeVisible();
    expect(backend.accountTypeChoices).toEqual([]);
    await page.getByRole("checkbox", { name: AGREEMENT }).check();
    await hunting.click();
    await expect(page.getByRole("heading", { name: "My CVs" })).toBeVisible();
    expect(backend.accountTypeChoices).toEqual([{ account_type: "candidate", cv_consent: "2026-12-29" }]);
  });

  test("a new hiring team isn't asked about a CV", async ({ page, backend }) => {
    await page.goto("/signin");
    await google(page).click();
    await page.getByRole("button", { name: "Continue as a hiring team" }).click();
    await expect(page).toHaveURL("/onboarding");
    expect(backend.accountTypeChoices).toEqual([{ account_type: "hr" }]);
  });

  test("a refused sign-in gets a plain message, and a second try works", async ({ page, backend }) => {
    backend.google = RECRUITER;
    backend.googleRefused = true;
    await page.goto("/signin");
    await google(page).click();
    await expect(page.getByRole("alert")).toHaveText("Google sign-in didn't work. Try again, or use your email.");
    backend.googleRefused = false;
    await google(page).click();
    await expect(page).toHaveURL("/app");
  });
});

test.describe("when Google can't be used, email still works", () => {
  async function signInByEmail(page: Page) {
    await page.getByLabel("Email").fill(RECRUITER.email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL("/app");
  }

  test("after closing Google's window", async ({ page, backend }) => {
    backend.google = null;
    await page.goto("/signin");
    await google(page).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await signInByEmail(page);
  });

  test("when Google's script is blocked, the button isn't shown", async ({ page, backend }) => {
    backend.googleScript = "blocked";
    const blocked = page.waitForEvent("requestfailed", (r) => r.url().includes("accounts.google.com"));
    await page.goto("/signin");
    await blocked;
    await expect(page.getByText("or use your email")).toHaveCount(0);
    await expect(google(page)).toHaveCount(0);
    await signInByEmail(page);
  });

  test.describe("inside LinkedIn's own browser", () => {
    test.use({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [LinkedInApp]/9.30.1234",
    });
    test("people are told to open Chrome or Safari, or use email", async ({ page, backend: _ }) => {
      const asked: string[] = [];
      page.on("request", (r) => r.url().includes("accounts.google.com") && asked.push(r.url()));
      await page.goto("/signin");
      await expect(page.getByText(/open this page in Chrome or Safari/i)).toBeVisible();
      await expect(google(page)).toHaveCount(0);
      await signInByEmail(page);
      expect(asked).toEqual([]);
    });
  });
});

test("someone who only uses Google sees that in their account, without an email form", async ({ page, backend }) => {
  backend.google = { ...JOB_SEEKER, providers: ["google"] };
  await page.goto("/signin");
  await google(page).click();
  await expect(page).toHaveURL("/me");
  await page.goto("/me/account");
  await expect(page.getByText(/You sign in with Google/)).toBeVisible();
  await expect(page.getByLabel("New email address")).toHaveCount(0);
});

test("the button matches light and dark", async ({ page, backend: _ }) => {
  await page.goto("/signin");
  await expect(google(page)).toHaveAttribute("data-theme", "outline");
  await page.getByRole("button", { name: /theme|dark/i }).click();
  await expect(google(page)).toHaveAttribute("data-theme", "outline_dark");
});

test("the live security headers let Google's button in, and nothing else new", async ({ page, backend: _ }) => {
  // The preview server doesn't send Cloudflare's headers, so add the ones this build wrote.
  const csp = /Content-Security-Policy: (.+)/.exec(readFileSync("dist-e2e/_headers", "utf8"))![1];
  expect(csp).toContain("frame-src https://accounts.google.com/gsi/");
  const problems: string[] = [];
  page.on("console", (m) => /Content Security Policy/i.test(m.text()) && problems.push(m.text()));
  await page.route("**/signin", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": csp } });
  });
  await page.goto("/signin");
  await expect(google(page)).toBeVisible();
  expect(problems).toEqual([]);
});
