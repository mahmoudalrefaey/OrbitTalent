import { JOB_SEEKER, expect, newcomer, test } from "./support/backend";
import { PRIVACY_VERSION } from "../src/lib/privacy";
import { seriousA11yProblems } from "./support/a11y";

const AGREEMENT = /^I'm 18 or older and agree to the privacy policy[^,]*$/;

test.describe("the privacy page", () => {
  test("is linked from the footer, sign-up and sign-in", async ({ page, backend: _ }) => {
    await page.goto("/pricing");
    await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
    await expect(page).toHaveURL("/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy at Orbit Talent");
    await expect(page.getByText("The people, jobs and scores on this page are examples.")).toHaveCount(0);
    for (const path of ["/signin", "/signup", "/signup?as=candidate"]) {
      await page.goto(path);
      await expect(page.locator('a[href="/privacy"]').first()).toBeVisible();
    }
  });

  test("reads in Arabic, right to left, at an address that can be shared", async ({ page, backend: _ }) => {
    await page.goto("/privacy");
    await page.getByRole("link", { name: "العربية" }).click();
    await expect(page).toHaveURL("/privacy?lang=ar");
    const notice = page.locator('article[lang="ar"][dir="rtl"]');
    await expect(notice.getByRole("heading", { level: 1 })).toContainText("الخصوصية");
    await page.reload();
    await expect(notice).toBeVisible();
    await page.getByRole("link", { name: "English" }).click();
    await expect(page.locator('article[lang="en"]')).toBeVisible();
  });

  for (const path of ["/privacy", "/privacy?lang=ar", "/signup?as=candidate"]) {
    for (const size of ["", " @mobile"]) {
      test(`${path} has no serious accessibility problems and fits the screen${size}`, async ({ page, backend: _ }) => {
        await page.goto(path);
        await page.getByRole("heading", { level: 1 }).waitFor();
        expect(await seriousA11yProblems(page)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      });
    }
  }
});

const top = async (l: import("@playwright/test").Locator) => (await l.boundingBox())!.y;

test("privacy stays at the bottom of sign-up and sign-in", async ({ page, backend: _ }) => {
  await page.goto("/signup?as=candidate");
  const box = page.getByRole("checkbox", { name: AGREEMENT });
  expect(await top(box)).toBeGreaterThan(await top(page.getByLabel("Password", { exact: true })));
  expect(await top(box)).toBeLessThan(await top(page.getByRole("button", { name: "Create account" })));
  // The link opens the policy in a new tab and doesn't tick the box.
  const policy = page.waitForEvent("popup");
  await page.locator("label").getByRole("link", { name: /privacy policy/ }).click();
  await expect(await policy).toHaveURL("/privacy");
  await expect(box).not.toBeChecked();

  for (const [path, last] of [["/signup", "Sign in"], ["/signin", "Sign up"]] as const) {
    await page.goto(path);
    const link = page.locator('a[href="/privacy"]');
    await expect(link).toHaveCount(1);
    expect(await top(link)).toBeGreaterThan(await top(page.getByRole("link", { name: last, exact: true })));
  }
});

test.describe("agreeing to how a CV is used", () => {
  async function fillIn(page: import("@playwright/test").Page) {
    await page.getByLabel("Name").fill("  Nour Test ");
    await page.getByLabel("Email").fill("nour@example.com");
    await page.getByLabel("Password", { exact: true }).fill("a-good-long-password");
  }

  test("a job hunter has to tick the box, and the date of the notice is sent", async ({ page, backend }) => {
    await page.goto("/signup?as=candidate");
    const box = page.getByRole("checkbox", { name: AGREEMENT });
    await expect(box).not.toBeChecked();
    await fillIn(page);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Tick this box to continue.")).toBeVisible();
    await expect(box).toBeFocused();
    expect(backend.signUps).toEqual([]);

    await box.check();
    await expect(page.getByText("Tick this box to continue.")).toHaveCount(0);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    expect(backend.signUps).toEqual([
      { email: "nour@example.com", data: { name: "Nour Test", account_type: "candidate", cv_consent: PRIVACY_VERSION } },
    ]);
  });

  test("a hiring team isn't asked, also after trying the other side", async ({ page, backend }) => {
    await page.goto("/signup?as=candidate");
    await page.getByRole("checkbox", { name: AGREEMENT }).check();
    await page.getByRole("radio", { name: /I'm hiring/ }).check({ force: true });
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await fillIn(page);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Skip for now" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    expect(backend.signUps).toEqual([{ email: "nour@example.com", data: { name: "Nour Test", account_type: "hr" } }]);
  });

  for (const [side, path, go] of [["job hunter", "/signup?as=candidate", "Create account"], ["hiring team", "/signup", "Continue"]] as const) {
    test(`a ${side} has to give their name`, async ({ page, backend }) => {
      await page.goto(path);
      await expect(page.getByText("(optional)")).toHaveCount(0);
      await fillIn(page);
      const next = page.getByRole("button", { name: go, exact: true });
      await expect(next).toBeEnabled();
      await page.getByLabel("Name").fill("   ");
      await page.getByLabel("Name").blur();
      await expect(page.getByText("Name is required")).toBeVisible();
      await expect(next).toBeDisabled();
      expect(backend.signUps).toEqual([]);
    });
  }

  test("someone without Google who still has to choose a side ticks the box", async ({ page, signIn, backend }) => {
    backend.accounts = [{ ...newcomer(), providers: ["email"] }];
    await signIn(backend.accounts[0]);
    const hunting = page.getByRole("button", { name: "Continue as a job hunter" });
    await hunting.click();
    await expect(page.getByText("Tick this box to continue.")).toBeVisible();
    expect(backend.accountTypeChoices).toEqual([]);
    await page.getByRole("checkbox", { name: AGREEMENT }).check();
    await hunting.click();
    await expect(page.getByRole("heading", { name: "Nice to meet you, Nour" })).toBeVisible();
    expect(backend.accountTypeChoices).toEqual([{ account_type: "candidate", cv_consent: PRIVACY_VERSION }]);
  });

  for (const size of ["", " @mobile"]) {
    test(`choosing a side after signing in has no serious accessibility problems${size}`, async ({ page, signIn, backend }) => {
      backend.accounts = [newcomer()];
      await signIn(backend.accounts[0]);
      await expect(page).toHaveURL("/welcome");
      expect(await seriousA11yProblems(page)).toEqual([]);
    });
  }

  test("someone who already has an account isn't asked again", async ({ page, signIn }) => {
    await signIn(JOB_SEEKER);
    await expect(page.getByRole("heading", { name: "Hello, Omar" })).toBeVisible();
    await expect(page.getByRole("checkbox")).toHaveCount(0);
  });
});
