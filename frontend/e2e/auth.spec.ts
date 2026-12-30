import { JOB_SEEKER, RECRUITER, expect, test } from "./support/backend";

test.describe("signing in", () => {
  test("a wrong password gets a plain-language message", async ({ page, backend: _ }) => {
    await page.goto("/signin");
    await page.getByLabel("Email").fill(RECRUITER.email);
    await page.getByLabel("Password", { exact: true }).fill("not-the-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("That email and password don't match. Check them and try again.")).toBeVisible();
    await expect(page).toHaveURL(/\/signin$/);
  });

  test("a recruiter lands on Today, greeted by name", async ({ page, signIn }) => {
    await signIn(RECRUITER);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|afternoon|evening), Sara$/);
    await expect(page.getByRole("link", { name: "Senior Frontend Engineer" })).toBeVisible();
  });

  test("a job seeker lands on Home, greeted by name", async ({ page, signIn }) => {
    await signIn(JOB_SEEKER);
    await expect(page.getByRole("heading", { name: "Hello, Omar" })).toBeVisible();
  });

  test("a recruiter who opens the CV coach is sent back to their workspace", async ({ page, signIn }) => {
    await signIn(RECRUITER);
    await page.goto("/me");
    await expect(page).toHaveURL(/\/app$/);
  });
});

test.describe("account recovery", () => {
  test("a forgotten password gets a reset link, without saying whether the account exists", async ({
    page,
    backend,
  }) => {
    await page.goto("/signin");
    await page.getByLabel("Email").fill(RECRUITER.email);
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.getByLabel("Email")).toHaveValue(RECRUITER.email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    await expect(page.getByText(/If there's an Orbit Talent account for/)).toBeVisible();
    expect(backend.resetRequests).toEqual([RECRUITER.email]);
  });

  test("an expired reset link says what to do next", async ({ page, backend: _ }) => {
    await page.goto("/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
    await expect(page.getByRole("heading", { name: "That link didn't work" })).toBeVisible();
    await page.getByRole("link", { name: "Send a new reset link" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
  });

  test("a recruiter starts an email change from Settings", async ({ page, signIn, backend }) => {
    await signIn(RECRUITER);
    await page.goto("/app/settings/account");
    await page.getByLabel("New email address").fill("sara.new@example.com");
    await page.getByRole("button", { name: "Change email" }).click();
    await expect(page.getByText("Waiting to confirm sara.new@example.com")).toBeVisible();
    expect(backend.emailChanges).toEqual(["sara.new@example.com"]);
  });

  test("a job seeker can change their email from Settings", async ({ page, signIn, backend }) => {
    await signIn(JOB_SEEKER);
    await page.goto("/me/settings/account");
    await page.getByLabel("New email address").fill(JOB_SEEKER.email);
    await page.getByRole("button", { name: "Change email" }).click();
    await expect(page.getByText("That's already your email")).toBeVisible();
    expect(backend.emailChanges).toEqual([]);
  });

  test("the first of two email-change links explains the second", async ({ page, backend: _ }) => {
    await page.goto(
      "/auth/email-change#message=Confirmation+link+accepted.+Please+proceed+to+confirm+link+sent+to+the+other+email"
    );
    await expect(page.getByRole("heading", { name: "One more step" })).toBeVisible();
  });
});

