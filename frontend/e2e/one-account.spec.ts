import type { Page } from "@playwright/test";
import { JOB_SEEKER, expect, invited, openLink, test } from "./support/backend";

const IN_USE = 'This email is already in use. Adding "+" or dots doesn\'t make it a new address.';
const WAIT =
  "This email was used for an Orbit Talent account until recently. You can join with it again from 2027-01-07T12:30:00Z.";
const LINK_SENT = "We already sent a link to this inbox. Open it to finish signing up, or try again in 15 minutes.";
const TEMPORARY = "We can't accept temporary email addresses. Use one you'll keep, so you can always get back into your account.";
const waitShown = (page: Page) =>
  page.getByRole("alert").filter({ hasText: /You can join with it again from [67] January 2027 at \d\d:\d\d\.$/ });

async function signUp(page: Page, as: "hr" | "candidate") {
  await page.goto(`/signup?as=${as}`);
  await page.getByLabel("Email").fill("mona+1@gmail.com");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

for (const tag of ["", " @mobile"]) {
  test(`someone who adds "+" to their address is told, and no link is sent${tag}`, async ({ page, backend }) => {
    backend.refusesNewAccount = IN_USE;
    await signUp(page, "candidate");
    await expect(page.getByRole("alert").filter({ hasText: IN_USE })).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Email")).toBeFocused();
    await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
    // Their account may have no password yet.
    await page.getByRole("link", { name: /Choose a new password/ }).click();
    await expect(page).toHaveURL("/forgot-password");
  });

  test(`someone who just deleted their account sees when they can join again${tag}`, async ({ page, backend }) => {
    backend.refusesNewAccount = WAIT;
    await signUp(page, "candidate");
    await expect(waitShown(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
  });
}

for (const [what, text] of [["an unopened link", LINK_SENT], ["a temporary address", TEMPORARY]] as const) {
  test(`${what} gets its own explanation, which goes once the address changes`, async ({ page, backend }) => {
    backend.refusesNewAccount = text;
    await signUp(page, "hr");
    await expect(page.getByText(text)).toBeVisible();
    await expect(page.getByRole("link", { name: /Choose a new password/ })).toHaveCount(0);
    backend.refusesNewAccount = null;
    await page.getByLabel("Email").fill("mona@example.com");
    await expect(page.getByText(text)).toHaveCount(0);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  });
}

for (const [path, text] of [["/signup", IN_USE], ["/signin", WAIT]] as const) {
  test(`Google on ${path} gives the reason too`, async ({ page, backend }) => {
    backend.refusesNewAccount = text;
    await page.goto(path);
    await page.getByRole("button", { name: /with Google$/ }).click();
    await expect(text === WAIT ? waitShown(page) : page.getByText(IN_USE)).toBeVisible();
    expect(backend.signedIn).toBeNull();
  });
}

test("a link opened after the inbox got another account says why it can't be used", async ({ page, backend }) => {
  backend.link = invited();
  backend.meConflict = IN_USE;
  await openLink(page);
  await expect(page.getByText(IN_USE)).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to sign in" })).toBeVisible();
});

test("a link from an older email says so too", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  backend.meConflict = IN_USE;
  await page.goto("/auth/callback");
  await expect(page.getByText(IN_USE)).toBeVisible();
});

test("an email can't be changed to an inbox that has an account, and nothing is emailed", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  backend.refusesNewEmail = IN_USE;
  await page.goto("/me/settings");
  await page.getByLabel("New email address").fill("mona+1@gmail.com");
  await page.getByLabel("New email address").press("Enter");
  await expect(page.getByText(IN_USE)).toBeVisible();
  expect(backend.emailChanges).toEqual([]);
});
