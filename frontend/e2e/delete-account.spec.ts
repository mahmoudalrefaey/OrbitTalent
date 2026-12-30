import type { Page } from "@playwright/test";
import { seriousA11yProblems } from "./support/a11y";
import { EMAILED_CODE, JOB_SEEKER, PASSWORD, RECRUITER, expect, newcomer, test } from "./support/backend";

const start = (page: Page) => page.getByRole("button", { name: "Delete my account" });
const code = (page: Page) => page.getByLabel("Code from the email");
const rejoinDate = (page: Page) => page.getByText(/join again with the same email from 5 January 2027/);
const finish = (page: Page) => page.getByRole("button", { name: "Delete everything" });

/** The job seeker's home has all its answers, so none of them can arrive after what comes next. */
async function settled(page: Page) {
  await expect(page.getByRole("heading", { name: "Hello, Omar" })).toBeVisible();
  await page.waitForLoadState("networkidle");
}

for (const [who, account, path] of [
  ["a job seeker", JOB_SEEKER, "/me/settings/delete"],
  ["a hiring team", RECRUITER, "/app/settings/delete"],
] as const) {
  test(`${who} deletes their account with the code from their email`, async ({ page, signIn, backend }) => {
    await signIn(account);
    await page.goto(path);
    await expect(page.getByText(/can't join again with this email for 7 days/)).toBeVisible();
    await start(page).click();
    await expect(code(page)).toBeFocused();
    await expect(page.getByText(`We emailed a code to ${account.email}`)).toBeVisible();
    expect(backend.codesSent).toEqual([account.email]);
    expect(await seriousA11yProblems(page)).toEqual([]);

    await code(page).fill(EMAILED_CODE);
    await finish(page).click();
    await expect(page.getByRole("heading", { name: "Your account is deleted" })).toBeVisible();
    await expect(page).toHaveURL("/account-deleted");
    await expect(rejoinDate(page)).toBeVisible();
    expect(backend.deleted).toEqual([account.email]);
    expect(backend.signedIn).toBeNull();
    expect(await seriousA11yProblems(page)).toEqual([]);

    await page.goto(path);
    await expect(page).toHaveURL("/signin");
  });
}

test("a hiring team sees how much will go", async ({ page, signIn, backend }) => {
  await signIn();
  await page.goto("/app/settings/delete");
  await expect(page.getByText(`1 role and ${backend.candidates.length} people`)).toBeVisible();
});

test("a wrong code deletes nothing, and a new one can be sent", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await page.goto("/me/settings/delete");
  await start(page).click();
  await finish(page).click();
  await expect(page.getByText("Enter the code from the email")).toBeVisible();

  await code(page).fill("000000");
  await finish(page).click();
  await expect(page.getByText("That code is wrong or has expired.")).toBeVisible();
  expect(backend.deleted).toEqual([]);

  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByText("We sent a new code.")).toBeVisible();
  expect(backend.codesSent).toHaveLength(2);
  // Copied from an email, a code often brings spaces along.
  await code(page).fill(` ${EMAILED_CODE.slice(0, 3)} ${EMAILED_CODE.slice(3)} `);
  await finish(page).click();
  await expect(page).toHaveURL("/account-deleted");
});

test("if deleting fails, trying again doesn't need a new code", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await page.goto("/me/settings/delete");
  backend.deletionFails = true;
  await start(page).click();
  await code(page).fill(EMAILED_CODE);
  await finish(page).click();
  await expect(page.getByText(/Nothing was removed; try again/)).toBeVisible();
  // A code works once, so this must not ask Supabase to check it again.
  await page.route("**/auth/v1/verify", (r) => r.abort());
  await finish(page).click();
  await expect(page).toHaveURL("/account-deleted");
});

test("changing their mind keeps the account", async ({ page, signIn, backend }) => {
  await signIn();
  await page.goto("/app/settings/delete");
  await start(page).click();
  await page.getByRole("button", { name: "Keep my account" }).click();
  await expect(start(page)).toBeFocused();
  await expect(code(page)).toHaveCount(0);
  expect(backend.deleted).toEqual([]);
  await page.goto("/app");
  await expect(page).toHaveURL("/app");
});

test.describe("joining again too soon says when it's possible", () => {
  test("with email and password", async ({ page, backend }) => {
    backend.waiting.add(JOB_SEEKER.email);
    await page.goto("/signin");
    await page.getByLabel("Email").fill(JOB_SEEKER.email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(rejoinDate(page)).toBeVisible();
    await expect(page).toHaveURL("/account-deleted");
    expect(backend.signedIn).toBeNull();
  });

  test("with Google", async ({ page, backend }) => {
    backend.waiting.add(newcomer().email);
    await page.goto("/signup");
    await page.getByRole("button", { name: /with Google$/ }).and(page.locator(":not([inert] *)")).click();
    await expect(rejoinDate(page)).toBeVisible();
    expect(backend.accountTypeChoices).toEqual([]);
    expect(backend.signedIn).toBeNull();
  });
});

for (const path of ["/me", "/me/settings"]) {
  test(`a second device that opens ${path} is signed out and told why`, async ({ page, signIn, backend }) => {
    await signIn(JOB_SEEKER);
    await settled(page);
    backend.waiting.add(JOB_SEEKER.email); // Deleted from somewhere else.
    await page.goto(path);
    await expect(rejoinDate(page)).toBeVisible();
    await expect(page).toHaveURL("/account-deleted");
    expect(backend.signedIn).toBeNull();
  });
}

test("a tab that was already open is told why too, even on a slow connection", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await page.route(/static\/AccountDeleted/, async (r) => {
    await new Promise((done) => setTimeout(done, 1000));
    await r.fallback();
  });
  await settled(page);
  backend.waiting.add(JOB_SEEKER.email);
  await page.getByRole("link", { name: "Assessments" }).first().click();
  await expect(rejoinDate(page)).toBeVisible();
  await expect(page).toHaveURL("/account-deleted");
});

test("the code step fits a phone @mobile", async ({ page, signIn, backend: _ }) => {
  await signIn(JOB_SEEKER);
  await page.goto("/me/settings/delete");
  await start(page).click();
  await expect(finish(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
