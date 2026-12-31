import type { Page } from "@playwright/test";
import { JOB_SEEKER, PASSWORD, expect, test } from "./support/backend";

const IN_USE =
  'This email is already in use. Adding "+" or dots doesn\'t make it a new address. Sign in with the address you joined with.';
const WAIT =
  "This email was used for an Orbit Talent account until recently. You can join with it again from 2027-01-07T12:30:00Z.";
const waitShown = (page: Page) =>
  page.getByRole("alert").filter({ hasText: /You can join with it again from [67] January 2027 at \d\d:\d\d\.$/ });

async function fillIn(page: Page, as: "hr" | "candidate") {
  await page.goto(`/signup?as=${as}`);
  await page.getByLabel("Name", { exact: true }).fill("Mona Ali");
  await page.getByLabel("Email").fill("mona+1@gmail.com");
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  if (as === "candidate") await page.getByRole("checkbox").check();
}

for (const tag of ["", " @mobile"]) {
  test(`a job seeker who adds "+" to their address is told, and no link is sent${tag}`, async ({ page, backend }) => {
    backend.refusesNewAccount = IN_USE;
    await fillIn(page, "candidate");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText(IN_USE)).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
  });

  test(`someone who just deleted their account sees when they can join again${tag}`, async ({ page, backend }) => {
    backend.refusesNewAccount = WAIT;
    await fillIn(page, "candidate");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(waitShown(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
  });
}

test("a hiring team is brought back to the email field", async ({ page, backend }) => {
  backend.refusesNewAccount = IN_USE;
  await fillIn(page, "hr");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText(IN_USE)).toBeVisible();
  await expect(page.getByLabel("Email")).toBeFocused();
});

for (const [path, text] of [["/signup", IN_USE], ["/signin", WAIT]] as const) {
  test(`Google on ${path} gives the reason too`, async ({ page, backend }) => {
    backend.refusesNewAccount = text;
    await page.goto(path);
    await page.getByRole("button", { name: /with Google$/ }).click();
    await expect(text === WAIT ? waitShown(page) : page.getByText(IN_USE)).toBeVisible();
    expect(backend.signedIn).toBeNull();
  });
}

test("a link opened after the inbox got another account says why it can't be used", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  backend.meConflict = IN_USE;
  await page.goto("/auth/callback");
  await expect(page.getByText(IN_USE)).toBeVisible();
});
