import type { Page } from "@playwright/test";
import { seriousA11yProblems } from "./support/a11y";
import { JOB_SEEKER, RECRUITER, expect, joining, test } from "./support/backend";

const send = (page: Page) => page.getByRole("button", { name: "Send message" });
async function write(page: Page) {
  await page.getByLabel("Subject").fill("A question");
  await page.getByLabel("Message", { exact: true }).fill("How long does a check take?");
}

test("a visitor finds an answer and writes to us", async ({ page, backend }) => {
  await page.goto("/pricing");
  await page.getByRole("contentinfo").getByRole("link", { name: "Help" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How can we help?");
  await expect(page.getByText("The people, jobs and scores on this page are examples.")).toHaveCount(0);
  const answer = page.getByText(/up to 5 MB\. In a PDF/);
  await expect(answer).toBeHidden();
  await page.getByText("Which CV files can I use?").click();
  await expect(answer).toBeVisible();
  await page.getByRole("article").getByRole("link", { name: "Write to us" }).last().click();
  await expect(page).toHaveURL("/contact");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Write to us");
  await expect(page.getByRole("heading", { name: "Before you write" })).toBeVisible();
  await expect(page.getByText(/We answer by email within 6 business days/)).toBeVisible();
  expect(await page.content()).not.toContain("hello@orbit-talent.com");

  await send(page).click();
  for (const text of ["Enter your email, so we can answer", "Enter a subject", "Write your message"]) await expect(page.getByText(text)).toBeVisible();
  await expect(page.getByLabel("Your email")).toBeFocused();
  await page.getByLabel("Your email").fill("omar@");
  await write(page);
  await send(page).click();
  await expect(page.getByText("Enter a valid email address")).toBeVisible();
  expect(backend.messages).toEqual([]);

  await page.getByLabel("Your email").fill("omar@example.com");
  await send(page).click();
  await expect(page.getByRole("heading", { name: "Your message is sent" })).toBeFocused();
  await expect(page.getByText("We'll answer to omar@example.com within 6 business days.")).toBeVisible();
  expect(backend.messages).toEqual([
    { email: "omar@example.com", subject: "A question", message: "How long does a check take?", website: "", signedIn: false },
  ]);
  await page.getByRole("button", { name: "Write another message" }).click();
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue("");
});

test("a message that isn't sent stays on the page", async ({ page, backend }) => {
  await page.goto("/contact");
  await page.getByLabel("Your email").fill("omar@example.com");
  await write(page);
  backend.contactFails = 503;
  await send(page).click();
  await expect(page.getByText("Your message wasn't sent")).toBeVisible();
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue("How long does a check take?");
  backend.contactFails = 429;
  await send(page).click();
  await expect(page.getByText(/can't take more messages today/)).toBeVisible();
  backend.contactFails = null;
  await send(page).click();
  await expect(page.getByRole("heading", { name: "Your message is sent" })).toBeVisible();
  expect(backend.messages).toHaveLength(1);
});

for (const [who, account, home, settings] of [
  ["a job seeker", JOB_SEEKER, "/me", "/me/settings/devices"],
  ["a hiring team", RECRUITER, "/app", "/app/settings/devices"],
] as const) {
  test(`${who} opens Help from the account menu, writes with their address filled in, and goes back`, async ({ page, signIn, backend }) => {
    await signIn(account);
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("link", { name: "Help" }).click();
    await expect(page).toHaveURL("/help");
    await page.getByRole("contentinfo").getByRole("link", { name: "Write to us" }).click();
    await expect(page.getByLabel("Your email")).toHaveValue(account.email);
    await page.getByLabel("Your email").fill("another@example.com");
    await write(page);
    await send(page).click();
    await expect(page.getByRole("heading", { name: "Your message is sent" })).toBeVisible();
    expect(backend.messages[0]).toMatchObject({ email: "another@example.com", signedIn: true });

    const top = page.getByRole("banner");
    await expect(top.getByRole("link", { name: "Sign in" })).toHaveCount(0);
    await expect(top.getByRole("link", { name: "Get started" })).toHaveCount(0);
    await page.getByRole("link", { name: "See common questions" }).click();
    await page.getByText("Someone else may be using my account").click();
    await expect(page.getByRole("link", { name: "Settings, Devices" })).toHaveAttribute("href", settings);
    await top.getByRole("link", { name: "Back to my account" }).click();
    await expect(page).toHaveURL(home);
  });
}

test("step 2 of joining links to Help in a new tab", async ({ page, signIn, backend }) => {
  const person = joining();
  backend.accounts = [person];
  await signIn(person);
  await expect(page).toHaveURL("/start");
  const tab = page.waitForEvent("popup");
  await page.getByRole("link", { name: /^Help/ }).first().click();
  await expect(await tab).toHaveURL("/help");
  await expect(page).toHaveURL("/start");
});

test("Help and Write to us read in Arabic, right to left", async ({ page, backend }) => {
  await page.goto("/help");
  await page.getByRole("link", { name: "العربية" }).click();
  await expect(page).toHaveURL("/help?lang=ar");
  await expect(page.locator('article[lang="ar"][dir="rtl"]')).toBeVisible();
  await page.getByRole("article").getByRole("link", { name: "راسلنا" }).last().click();
  await expect(page).toHaveURL("/contact?lang=ar");
  await expect(page.locator('article[lang="ar"][dir="rtl"]')).toBeVisible();
  backend.contactFails = 503;
  await page.getByLabel("بريدك الإلكتروني").fill("omar@example.com");
  await page.getByLabel("الموضوع").fill("سؤال");
  await page.getByLabel("الرسالة", { exact: true }).fill("كم يستغرق الفحص؟");
  await page.getByRole("button", { name: "إرسال الرسالة" }).click();
  await expect(page.getByText("لم تُرسل رسالتك")).toBeVisible();
  // Nothing in English from the server.
  await expect(page.getByText("Not now")).toHaveCount(0);
});

for (const path of ["/help", "/help?lang=ar", "/contact", "/contact?lang=ar"]) {
  for (const size of ["", " @mobile"]) {
    test(`${path} is accessible with its answers open, in light and dark, and fits${size}`, async ({ page, backend: _ }) => {
      await page.goto(path);
      await page.getByRole("heading", { level: 1 }).waitFor();
      await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await page.waitForTimeout(400);
        expect(await seriousA11yProblems(page)).toEqual([]);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
}

test("no public page names the companies we use", async ({ page, backend: _ }) => {
  for (const path of ["/", "/job-seekers", "/hiring-teams", "/pricing", "/about", "/privacy", "/privacy?lang=ar", "/help", "/contact", "/signin", "/signup?as=candidate"]) {
    await page.goto(path);
    await page.getByRole("heading", { level: 1 }).first().waitFor();
    expect(await page.locator("body").textContent(), path).not.toMatch(/supabase|railway|brevo|cloudflare|gemini/i);
  }
});

test("the header's parts don't overlap for someone who's signed in @mobile", async ({ page, signIn }) => {
  await signIn(JOB_SEEKER);
  for (const width of [320, 390, 600]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/help");
    const top = page.getByRole("banner");
    await expect(top.getByRole("link", { name: "Back to my account" })).toBeVisible();
    const logo = (await top.getByRole("link", { name: "Orbit Talent home" }).locator("svg:visible, img:visible").first().boundingBox())!;
    const theme = (await top.getByRole("button", { name: /theme/ }).boundingBox())!;
    expect(logo.x + logo.width, `${width}`).toBeLessThanOrEqual(theme.x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});
