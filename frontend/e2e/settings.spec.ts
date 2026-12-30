import type { Page } from "@playwright/test";
import { seriousA11yProblems } from "./support/a11y";
import { JOB_SEEKER, PASSWORD, RECRUITER, expect, newcomer, test } from "./support/backend";

const NEW = "a-new-Password-2";
const save = (page: Page) => page.getByRole("button", { name: "Save changes" });
/** People press the label; the radio itself is only there for keyboards and screen readers. */
const theme = (page: Page, name: string) => page.getByRole("radiogroup", { name: "Appearance" }).getByText(name).click();
const isDark = (page: Page) => page.evaluate(() => document.documentElement.classList.contains("dark"));

const SIDES = [
  ["a job seeker", JOB_SEEKER, "/me/settings"],
  ["a hiring team", RECRUITER, "/app/settings"],
] as const;

for (const [who, account, path] of SIDES) {
  for (const size of ["", " @mobile"]) {
    test(`Settings for ${who} is accessible in light and dark, and fits the screen${size}`, async ({ page, signIn }) => {
      await signIn(account);
      await page.getByRole("button", { name: "Account menu" }).click();
      await page.getByRole("link", { name: "Settings" }).filter({ visible: true }).last().click();
      await expect(page).toHaveURL(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
      for (const choice of ["Light", "Dark"]) {
        await theme(page, choice);
        // Colours fade in over a moment; axe would measure them half way.
        await page.waitForTimeout(400);
        expect(await seriousA11yProblems(page)).toEqual([]);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  test(`${who} changes their name`, async ({ page, signIn, backend }) => {
    await signIn(account);
    await page.goto(path);
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue(account.name);
    await expect(save(page)).toBeDisabled();
    await page.getByLabel("Name", { exact: true }).fill("  ");
    await save(page).click();
    await expect(page.getByText("Enter your name")).toBeVisible();
    expect(backend.detailChanges).toEqual([]);

    await page.getByLabel("Name", { exact: true }).fill("New Name");
    await save(page).click();
    await expect(page.getByText("Your details are saved.")).toBeVisible();
    expect(backend.detailChanges).toEqual([{ name: "New Name" }]);
    await page.getByRole("button", { name: "Account menu" }).click();
    await expect(page.getByText("New Name")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("New Name");
  });

  test(`${who} downloads their data`, async ({ page, signIn, backend }) => {
    await signIn(account);
    await page.goto(path);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download my data" }).click();
    expect((await download).suggestedFilename()).toBe("orbit-talent-data.zip");
    backend.exportFails = true;
    await page.getByRole("button", { name: "Download my data" }).click();
    await expect(page.getByText("We couldn't collect your files right now.")).toBeVisible();
  });
}

test("a hiring team changes their role and company name", async ({ page, signIn, backend }) => {
  await signIn();
  await page.goto("/app/settings");
  await expect(page.getByLabel("Company")).toHaveValue("Sara's workspace");
  await page.getByLabel("Company").fill("Acme");
  await page.getByLabel("Your role").fill("Recruiter");
  await save(page).click();
  await expect(page.getByText("Your details are saved.")).toBeVisible();
  expect(backend.detailChanges).toEqual([{ job_title: "Recruiter" }, { name: "Acme" }]);
});

test("someone who isn't an admin sees the company but can't rename it", async ({ page, signIn, backend }) => {
  const member = { ...RECRUITER, me: { ...RECRUITER.me, workspace: { id: 1, name: "Acme", role: "member" } } };
  backend.accounts = [member];
  await signIn(member);
  await page.goto("/app/settings");
  await expect(page.getByLabel("Company")).toHaveValue("Acme");
  await expect(page.getByLabel("Company")).not.toBeEditable();
  await expect(page.getByText("Only an admin can change this.")).toBeVisible();
});

test("a job seeker has no company or role to fill in", async ({ page, signIn }) => {
  await signIn(JOB_SEEKER);
  await page.goto("/me/settings");
  await expect(page.getByLabel("Name", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Company")).toHaveCount(0);
  await expect(page.getByLabel("Your role")).toHaveCount(0);
});

test("changing the password needs the current one, and signs out other devices", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await page.goto("/me/settings");
  const change = page.getByRole("button", { name: "Change password" });
  await change.click();
  await expect(page.getByText("Enter your current password")).toBeVisible();

  await page.getByLabel("Current password").fill("not-my-password");
  await page.getByLabel("New password").fill("short");
  await change.click();
  await expect(page.getByText("Use at least 8 characters")).toBeVisible();
  await page.getByLabel("New password").fill(NEW);
  await change.click();
  await expect(page.getByText("That's not your current password.")).toBeVisible();
  expect(backend.password).toBe(PASSWORD);
  expect(backend.signOuts).toEqual([]);

  await page.getByLabel("Current password").fill(PASSWORD);
  await change.click();
  await expect(page.getByText(/Your password is changed/)).toBeVisible();
  expect(backend.password).toBe(NEW);
  expect(backend.signOuts).toEqual(["others"]);
  await expect(page.getByLabel("Current password")).toHaveValue("");
  await expect(page).toHaveURL("/me/settings");
});

test("someone who uses Google can set a password by email instead", async ({ page, backend }) => {
  backend.google = { ...JOB_SEEKER, providers: ["google"] };
  await page.goto("/signin");
  await page.getByRole("button", { name: /Google/ }).click();
  await expect(page).toHaveURL("/me");
  await page.goto("/me/settings");
  await expect(page.getByLabel("Current password")).toHaveCount(0);
  await page.getByRole("link", { name: "Set a password by email" }).click();
  await expect(page.getByLabel("Email")).toHaveValue(JOB_SEEKER.email);
});

test("Sign out leaves other devices alone; Sign out everywhere doesn't", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  expect(backend.signOuts).toEqual(["local"]);

  await signIn(JOB_SEEKER);
  await page.goto("/me/settings");
  backend.signOutFails = true;
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(page.getByText("You're still signed in")).toBeVisible();
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(page).toHaveURL("/signin");
  expect(backend.signOuts).toEqual(["local", "global"]);
});

test("the theme can follow the device", async ({ page, signIn }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await signIn(JOB_SEEKER);
  await page.goto("/me/settings");
  await expect(page.getByRole("radio", { name: "Match my device" })).toBeChecked();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => isDark(page)).toBe(true);

  await theme(page, "Light");
  await expect.poll(() => isDark(page)).toBe(false);
  await page.reload();
  await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
  expect(await isDark(page)).toBe(false);
  await theme(page, "Match my device");
  await page.reload();
  expect(await isDark(page)).toBe(true);
});

test("the old Account address still works", async ({ page, signIn }) => {
  await signIn(JOB_SEEKER);
  await page.goto("/me/account");
  await expect(page).toHaveURL("/me/settings");
});

test("hiring sign-up saves the company and role, unless they're skipped", async ({ page, backend }) => {
  const person = newcomer();
  const stepTwo = async () => {
    await page.goto("/signup");
    await page.getByLabel("Name", { exact: true }).fill("Nour");
    await page.getByLabel("Email").fill(person.email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Company").fill(" Acme ");
    await page.getByLabel("Your role").fill("Recruiter");
  };
  await stepTwo();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await stepTwo();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  expect(backend.signUps.map((s) => s.data)).toEqual([
    { name: "Nour", account_type: "hr", company: "Acme", job_title: "Recruiter" },
    { name: "Nour", account_type: "hr" },
  ]);
});
