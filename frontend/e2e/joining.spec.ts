import AxeBuilder from "@axe-core/playwright";
import { PRIVACY_VERSION } from "../src/lib/privacy";
import { seriousA11yProblems } from "./support/a11y";
import { JOB_SEEKER, LINK_TOKEN, PASSWORD, expect, invited, openLink, test } from "./support/backend";

const AGREEMENT = /^I'm 18 or older and agree to the privacy policy[^,]*$/;
const CHOSEN = "a-good-long-password";

for (const tag of ["", " @mobile"]) {
  test(`a job seeker joins: address, link, then everything else${tag}`, async ({ page, backend }) => {
    await page.goto("/signup?as=candidate");
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    await page.getByLabel("Email").fill(" nour@example.com ");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    expect(backend.signUps).toEqual([{ email: "nour@example.com", data: { account_type: "candidate" } }]);

    // A mail scanner that opens the link doesn't use it up: only the button does.
    backend.link = invited("candidate");
    await page.goto(`/auth/callback?token_hash=${LINK_TOKEN}&type=email`);
    await expect(page.getByRole("heading", { name: "Confirm your email" })).toBeVisible();
    expect(await seriousA11yProblems(page)).toEqual([]);
    expect(backend.link).not.toBeNull();
    await page.getByRole("button", { name: "Confirm my email" }).click();

    await expect(page).toHaveURL("/welcome");
    await expect(page.getByText("nour@example.com")).toBeVisible();
    await expect(page.getByRole("radio", { name: /I'm job hunting/ })).toBeChecked();
    expect(await seriousA11yProblems(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    const create = page.getByRole("button", { name: "Create account" });
    await create.click();
    await expect(page.getByText("Enter your name")).toBeVisible();
    await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
    await page.getByLabel("Name", { exact: true }).fill("  Nour   Test ");
    await page.getByLabel("Choose a password").fill("short");
    await create.click();
    await expect(page.getByText("Use at least 8 characters")).toBeVisible();
    await page.getByLabel("Choose a password").fill(CHOSEN);
    await create.click();
    await expect(page.getByText("Tick this box to continue.")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: AGREEMENT })).toBeFocused();
    expect(backend.joined).toEqual([]);
    await page.getByRole("checkbox", { name: AGREEMENT }).check();
    await create.click();

    await expect(page.getByRole("heading", { name: "Nice to meet you, Nour" })).toBeVisible();
    expect(backend.joined).toEqual([{ name: "Nour Test", company: null, job_title: null }]);
    expect(backend.password).toBe(CHOSEN);
    expect(backend.accountTypeChoices).toEqual([{ account_type: "candidate", cv_consent: PRIVACY_VERSION }]);
  });
}

test("a hiring team gives its company and role, or leaves them out", async ({ page, backend }) => {
  for (const [company, role, saved] of [
    [" Acme ", "Recruiter", { name: "Nour", company: "Acme", job_title: "Recruiter" }],
    ["", "", { name: "Nour", company: null, job_title: null }],
  ] as const) {
    backend.link = invited("hr");
    await openLink(page);
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await page.getByLabel("Name", { exact: true }).fill("Nour");
    await page.getByLabel("Choose a password").fill(CHOSEN);
    await page.getByLabel("Company").fill(company);
    await page.getByRole("textbox", { name: /Your role/ }).fill(role);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL("/onboarding");
    expect(backend.joined.at(-1)).toEqual(saved);
    expect(backend.accountTypeChoices.at(-1)).toEqual({ account_type: "hr" });
  }
});

test("the side picked before confirming is only a suggestion", async ({ page, backend }) => {
  backend.link = invited("hr");
  await openLink(page);
  await page.getByLabel("Company").fill("Someone else's idea");
  await page.getByRole("radio", { name: /I'm job hunting/ }).check({ force: true });
  await expect(page.getByLabel("Company")).toHaveCount(0);
  await page.getByLabel("Name", { exact: true }).fill("Nour");
  await page.getByLabel("Choose a password").fill(CHOSEN);
  await page.getByRole("checkbox", { name: AGREEMENT }).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Nice to meet you, Nour" })).toBeVisible();
  expect(backend.joined).toEqual([{ name: "Nour", company: null, job_title: null }]);
});

test("a hiccup after the password was saved doesn't get in the way of trying again", async ({ page, backend }) => {
  backend.link = invited("hr");
  backend.accountTypeFails = true;
  await openLink(page);
  await page.getByLabel("Name", { exact: true }).fill("Nour");
  await page.getByLabel("Choose a password").fill(CHOSEN);
  const create = page.getByRole("button", { name: "Create account" });
  await create.click();
  await expect(page.getByText("Try again shortly.")).toBeVisible();
  await create.click();
  await expect(page).toHaveURL("/onboarding");
  expect(backend.password).toBe(CHOSEN);
});

test("someone who left before finishing goes on where they stopped, without a second password", async ({ page, signIn, backend }) => {
  const person = invited("candidate");
  person.me.needs_password = false; // They chose one through "Forgot password?".
  backend.accounts = [person];
  await signIn(person);
  await expect(page.getByRole("heading", { name: "Finish your account" })).toBeVisible();
  await expect(page.getByLabel("Choose a password")).toHaveCount(0);
});

test("a link that was used offers a new one, or the way in for someone who's already in", async ({ page, signIn }) => {
  await openLink(page);
  await expect(page.getByText(/It has expired or was already used/)).toBeVisible();
  await page.getByRole("link", { name: "Send me a new link" }).click();
  await expect(page).toHaveURL("/forgot-password");
  await signIn(JOB_SEEKER);
  await openLink(page);
  await expect(page).toHaveURL("/me");
});

test.describe("the check that someone is human", () => {
  test("goes along with every request that sends an email or a password", async ({ page, signIn, backend }) => {
    // The stand-in for Supabase refuses these without an answer, or with one used before.
    await page.goto("/signup");
    await page.getByLabel("Email").fill("nour@example.com");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(JOB_SEEKER.email);
    await page.getByRole("button", { name: /Send/ }).click();
    await expect(page.getByText("Reset link sent")).toBeVisible();
    await signIn(JOB_SEEKER);
    expect(backend.resetRequests).toEqual([JOB_SEEKER.email]);
    await expect(page.locator("dialog")).toHaveCount(0);
  });

  for (const tag of ["", " @mobile"]) {
    test(`shows a box to tick when it isn't sure${tag}`, async ({ page, backend }) => {
      backend.human = "asks";
      await page.goto("/signin");
      await page.getByLabel("Email").fill(JOB_SEEKER.email);
      await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
      const go = page.getByRole("button", { name: "Sign in", exact: true });
      await go.click();
      const box = page.getByRole("dialog", { name: "Check that you're human" });
      await expect(box).toBeVisible();
      await expect(box.getByRole("checkbox")).toBeFocused();
      expect((await new AxeBuilder({ page }).include("dialog").analyze()).violations).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(box).toHaveCount(0);
      await expect(page.getByText("Tick the box to show that you're human, then try again.")).toBeVisible();
      await go.click();
      await box.getByRole("checkbox").click(); // Not check(): the box goes away once it's ticked.
      await expect(page).toHaveURL("/me");
    });
  }

  for (const human of ["blocked", "fails"] as const) {
    test(`says what to do when it ${human === "blocked" ? "can't load" : "goes wrong"}, and a second try works`, async ({ page, backend }) => {
      backend.human = human;
      await page.goto("/signup");
      await page.getByLabel("Email").fill("nour@example.com");
      const go = page.getByRole("button", { name: "Continue", exact: true });
      await go.click();
      await expect(page.getByText(/We couldn't check that you're human/)).toBeVisible();
      expect(backend.signUps).toEqual([]);
      backend.human = "passes";
      if (human === "fails") await page.reload(); // The stand-in's script is already loaded.
      await page.getByLabel("Email").fill("nour@example.com");
      await go.click();
      await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    });
  }
});
