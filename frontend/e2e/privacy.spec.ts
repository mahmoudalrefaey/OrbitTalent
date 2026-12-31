import { JOB_SEEKER, expect, invited, newcomer, openLink, test } from "./support/backend";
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

  test("explains the check that you're human while it's on", async ({ page, backend: _ }) => {
    await page.goto("/privacy");
    await expect(page.locator("article").getByText(/that you're a person/)).toHaveCount(2);
    await page.goto("/privacy?lang=ar");
    await expect(page.locator("article").getByText(/أنك إنسان/)).toHaveCount(2);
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

test("privacy stays at the bottom of sign-up and sign-in", async ({ page, backend }) => {
  backend.link = invited();
  await openLink(page);
  const box = page.getByRole("checkbox", { name: AGREEMENT });
  expect(await top(box)).toBeGreaterThan(await top(page.getByLabel("Choose a password")));
  expect(await top(box)).toBeLessThan(await top(page.getByRole("button", { name: "Create account" })));
  // The link opens the policy in a new tab and doesn't tick the box.
  const policy = page.waitForEvent("popup");
  await page.locator("label").getByRole("link", { name: /privacy policy/ }).click();
  await expect(await policy).toHaveURL("/privacy");
  await expect(box).not.toBeChecked();

  backend.signedIn = null;
  await page.evaluate(() => localStorage.clear());
  for (const [path, last] of [["/signup", "Sign in"], ["/signin", "Sign up"]] as const) {
    await page.goto(path);
    const link = page.locator('a[href="/privacy"]');
    await expect(link).toHaveCount(1);
    expect(await top(link)).toBeGreaterThan(await top(page.getByRole("link", { name: last, exact: true })));
  }
});

test.describe("agreeing to how a CV is used", () => {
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
