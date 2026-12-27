import { JOB_SEEKER, RECRUITER, expect, test } from "./support/backend";

test.describe("signing in", () => {
  test("a wrong password gets a plain-language message", async ({ page, backend: _ }) => {
    await page.goto("/signin");
    await page.getByLabel("Email").fill(RECRUITER.email);
    await page.getByLabel("Password", { exact: true }).fill("not-the-password");
    await page.getByRole("button", { name: /^Sign in/ }).click();
    await expect(page.getByText("That email and password don't match. Check them and try again.")).toBeVisible();
    await expect(page).toHaveURL(/\/signin$/);
  });

  test("a recruiter lands on Today, greeted by name", async ({ page, signIn }) => {
    await signIn(RECRUITER);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|afternoon|evening), Sara$/);
    await expect(page.getByRole("link", { name: "Senior Frontend Engineer" })).toBeVisible();
  });

  test("a job seeker lands in the CV coach", async ({ page, signIn }) => {
    await signIn(JOB_SEEKER);
    await expect(page.getByRole("heading", { name: "My CVs" })).toBeVisible();
  });

  test("a recruiter who opens the CV coach is sent back to their workspace", async ({ page, signIn }) => {
    await signIn(RECRUITER);
    await page.goto("/me");
    await expect(page).toHaveURL(/\/app$/);
  });
});
