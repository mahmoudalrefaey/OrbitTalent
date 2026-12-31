import type { Page } from "@playwright/test";
import { seriousA11yProblems } from "./support/a11y";
import { DEVICES, JOB_SEEKER, RECRUITER, expect, test } from "./support/backend";

type Layout = "slim" | "top" | "floating" | "side";
const LAYOUTS: Layout[] = ["top", "slim", "floating", "side"];
const NAMES = { slim: "Slim side", top: "Top bar", floating: "Floating bar", side: "Side menu" };

const use = (page: Page, layout: Layout) =>
  page.addInitScript((l) => localStorage.getItem("orbittalent-layout") ?? localStorage.setItem("orbittalent-layout", l), layout);
const pick = (page: Page, group: string, name: string) => page.getByRole("radiogroup", { name: group }).getByText(name, { exact: true }).click();
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
async function accessibleAndFits(page: Page) {
  await page.waitForLoadState("networkidle");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    // Colours fade over a moment; axe would measure them half way.
    await page.waitForTimeout(400);
    expect(await seriousA11yProblems(page), colorScheme).toEqual([]);
  }
  expect(await sideways(page)).toBeLessThanOrEqual(0);
}
const category = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("new people start with Top bar, and any layout can be chosen", async ({ page, signIn }) => {
  await signIn(JOB_SEEKER);
  await page.goto("/me/settings/appearance");
  await expect(page.getByRole("radio", { name: "Top bar" })).toBeChecked();
  for (const layout of ["slim", "floating", "side", "top"] as const) {
    await pick(page, "Layout", NAMES[layout]);
    // Still at the choice, with the keyboard on it.
    const radio = page.getByRole("radio", { name: NAMES[layout] });
    await expect(radio).toBeChecked();
    await expect(radio).toBeFocused();
    await expect(page.getByRole("radiogroup", { name: "Layout" })).toBeInViewport();
    await expect(page).toHaveURL("/me/settings/appearance");
    await page.reload();
    await expect(radio).toBeChecked();
  }
});

test("the keyboard moves through the layouts", async ({ page, signIn }) => {
  await signIn(RECRUITER);
  await page.goto("/app/settings/appearance");
  await page.getByRole("radio", { name: "Top bar" }).focus();
  for (const name of ["Slim side", "Floating bar", "Side menu"]) {
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name })).toBeChecked();
    await expect(page.getByRole("radio", { name })).toBeFocused();
  }
});

for (const layout of LAYOUTS) {
  for (const [who, account, base, sections] of [
    ["a job seeker", JOB_SEEKER, "/me", ["Account", "Security", "Devices", "Appearance", "Subscription", "My data", "Delete account"]],
    ["a hiring team", RECRUITER, "/app", ["Account", "Security", "Devices", "Appearance", "Scoring details", "My data", "Delete account"]],
  ] as const) {
    for (const size of ["", " @mobile"]) {
      test(`${NAMES[layout]}: Settings for ${who} is accessible in light and dark, and fits${size}`, async ({ page, signIn }) => {
        await use(page, layout);
        await signIn(account);
        await page.goto(`${base}/settings`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
        // Slim side's first tile is headed by the person's name. Phones have rows in every layout.
        const titles = layout === "slim" && !size ? [account.name, ...sections.slice(1)] : sections;
        await expect(page.getByRole("heading", { level: 3 })).toContainText(titles as string[]);
        await accessibleAndFits(page);
      });
    }
  }

  // The other two layouts show every section on the page checked above.
  if (layout === "slim" || layout === "floating") {
    for (const section of ["security", "devices", "appearance", "subscription"]) {
      test(`${NAMES[layout]}: ${section} on its own is accessible in light and dark, and fits`, async ({ page, signIn }) => {
        await use(page, layout);
        await signIn(JOB_SEEKER);
        await page.goto(`/me/settings/${section}`);
        await accessibleAndFits(page);
      });
    }
  }

  test(`${NAMES[layout]}: the menu, the account menu and every page work`, async ({ page, signIn }) => {
    await use(page, layout);
    for (const [account, menu] of [[RECRUITER, ["Today", "Roles", "People", "Settings"]], [JOB_SEEKER, ["Home", "My CVs", "Assessments", "Profile", "Settings"]]] as const) {
      await signIn(account);
      const nav = page.getByRole("navigation", { name: "Main" });
      await expect(nav).toHaveCount(1);
      for (const name of menu) {
        await nav.getByRole("link", { name, exact: true }).click();
        await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
        expect(await sideways(page), name).toBeLessThanOrEqual(0);
        // The page starts clear of the menu.
        const menuBox = (await nav.boundingBox())!, h1 = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
        const below = h1.y >= menuBox.y + menuBox.height, beside = h1.x >= menuBox.x + menuBox.width;
        expect(below || beside, name).toBe(true);
      }
      await page.getByRole("button", { name: "Account menu" }).click();
      for (const name of ["Settings", "Help"]) await expect(page.getByRole("link", { name }).last()).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeInViewport({ ratio: 1 });
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect(page).toHaveURL("/");
    }
  });

  test(`${NAMES[layout]}: categories fold away and stay folded, but an address opens its own`, async ({ page, signIn }) => {
    await use(page, layout);
    await signIn(JOB_SEEKER);
    await page.goto("/me/settings");
    const mine = page.getByRole("heading", { level: 3, name: "My data" });
    await expect(mine).toBeVisible();
    await category(page, "Your data").click();
    await expect(category(page, "Your data")).toHaveAttribute("aria-expanded", "false");
    await expect(mine).toBeHidden();
    await expect(page.getByRole("heading", { level: 3, name: "Devices" })).toBeVisible();
    await page.reload();
    await expect(category(page, "Your data")).toHaveAttribute("aria-expanded", "false");

    await page.goto("/me/settings/data");
    await expect(page.getByRole("button", { name: "Download my data" })).toBeInViewport();
  });

  for (const width of [1024, 1536]) {
    test(`${NAMES[layout]}: wide pages fit at ${width}`, async ({ page, signIn, backend }) => {
      await use(page, layout);
      await page.setViewportSize({ width, height: 800 });
      await signIn(RECRUITER);
      const job = `/app/jobs/${backend.job.id}`;
      for (const path of [`${job}/candidates`, `${job}/insights`, `${job}/settings`]) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        expect(await sideways(page), path).toBeLessThanOrEqual(0);
      }
    });
  }
}

test("Top bar's links go to each card and mark the one being read", async ({ page, signIn }) => {
  await use(page, "top");
  await signIn(JOB_SEEKER);
  await page.goto("/me/settings");
  const links = page.getByRole("navigation", { name: "Settings sections" });
  await links.getByRole("link", { name: "Delete account" }).click();
  await expect(page.getByRole("button", { name: "Delete my account" })).toBeInViewport();
  await expect(links.getByRole("link", { name: "Delete account" })).toHaveAttribute("aria-current", "location");
  await page.mouse.move(600, 400);
  await page.mouse.wheel(0, -5000);
  await expect(links.getByRole("link", { name: "Account", exact: true })).toHaveAttribute("aria-current", "location");
});

test("Floating bar opens and closes a row in place", async ({ page, signIn }) => {
  await use(page, "floating");
  await signIn(JOB_SEEKER);
  await page.goto("/me/settings");
  const row = page.getByRole("button", { name: /^Security/ });
  await row.click();
  await expect(page).toHaveURL("/me/settings/security");
  await expect(page.getByLabel("Current password")).toBeVisible();
  await expect(row).toBeFocused();
  await row.click();
  await expect(page).toHaveURL("/me/settings");
  await expect(page.getByLabel("Current password")).toHaveCount(0);
});

test("Slim side opens a section as a page and goes back", async ({ page, signIn }) => {
  await use(page, "slim");
  await signIn(JOB_SEEKER);
  await page.goto("/me/settings");
  await page.getByRole("link", { name: /^Subscription/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Subscription");
  await expect(page.getByText("Free plan.")).toBeVisible();
  await expect(page.getByRole("button", { name: /upgrade/i })).toHaveCount(0);
  await page.getByRole("link", { name: "All settings" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
});

test("each side has only its own sections", async ({ page, signIn }) => {
  await signIn(RECRUITER);
  await page.goto("/app/settings/subscription");
  await expect(page).toHaveURL("/app/settings");
  await page.goto("/app/settings/scoring");
  await expect(page.getByRole("switch", { name: "Show scoring details" })).toBeVisible();
});

test("devices: what they're called, where they are, and signing one out", async ({ page, signIn, backend }) => {
  await signIn(JOB_SEEKER);
  await page.goto("/me/settings/devices");
  const rows = page.getByRole("list", { name: "Signed-in devices" }).getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Chrome on Windows");
  await expect(rows.nth(0)).toContainText("Egypt");
  await expect(rows.nth(0)).toContainText("This device");
  await expect(rows.nth(0).getByRole("button")).toHaveCount(0);
  await expect(rows.nth(1)).toContainText("Safari on iPhone");
  await expect(rows.nth(1)).toContainText("Egypt, last active 2 days ago");
  await expect(rows.nth(2)).toContainText("Unknown device");
  await expect(rows.nth(2)).toContainText("Unknown location, last active 3 weeks ago");

  await rows.nth(1).getByRole("button", { name: "Sign out Safari on iPhone" }).click();
  await expect(page.getByText("Safari on iPhone is signed out.")).toBeVisible();
  await expect(rows).toHaveCount(2);
  expect(backend.devices.map((d) => d.id)).toEqual([DEVICES[0].id, DEVICES[2].id]);

  backend.devicesFail = true;
  await rows.nth(1).getByRole("button").click();
  await expect(page.getByText(/Unknown device is still signed in/)).toBeVisible();
  await expect(rows).toHaveCount(2);
});

test("devices that can't be loaded can be tried again", async ({ page, signIn, backend }) => {
  backend.devicesFail = true;
  await signIn(JOB_SEEKER);
  await page.goto("/me/settings/devices");
  await expect(page.getByText("We couldn't load your devices")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out everywhere" })).toBeVisible();
  backend.devicesFail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Chrome on Windows")).toBeVisible();
});

test("phones keep the menu at the bottom in every layout @mobile", async ({ page, signIn }) => {
  await signIn(JOB_SEEKER);
  for (const layout of LAYOUTS) {
    await page.evaluate((l) => localStorage.setItem("orbittalent-layout", l), layout);
    await page.goto("/me");
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav).toHaveCount(1);
    const box = (await nav.boundingBox())!;
    expect(box.y + box.height).toBeCloseTo(page.viewportSize()!.height, 0);
  }
});

test("phones aren't offered a layout, and Settings is the same whichever was saved @mobile", async ({ page, signIn }) => {
  await signIn(JOB_SEEKER);
  for (const layout of LAYOUTS) {
    await page.evaluate((l) => localStorage.setItem("orbittalent-layout", l), layout);
    await page.goto("/me/settings");
    await expect(page.getByRole("button", { name: /^Appearance/ }), layout).toHaveText("AppearanceMatch my device");
    await page.getByRole("button", { name: /^Appearance/ }).click();
    await expect(page.getByRole("radiogroup", { name: "Colours" })).toBeInViewport();
    await expect(page.getByRole("radiogroup", { name: "Layout" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Settings sections" })).toHaveCount(0);
  }
});

test("on a phone only the menu stays on screen, and an opened row stays in view @mobile", async ({ page, signIn }) => {
  await signIn(JOB_SEEKER);
  await page.goto("/me/settings");
  const account = page.getByRole("button", { name: "Account menu" });
  await account.click();
  await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");

  const row = page.getByRole("button", { name: /^Delete account/ });
  await row.click();
  await expect(page.getByRole("button", { name: "Delete my account" })).toBeVisible();
  await expect(row).toBeInViewport({ ratio: 1 });

  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await expect(account).not.toBeInViewport();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeInViewport({ ratio: 1 });
});

test("the saved layout comes back when the screen gets wide enough", async ({ page, signIn }) => {
  await use(page, "slim");
  await signIn(JOB_SEEKER);
  await page.setViewportSize({ width: 1023, height: 800 });
  await page.goto("/me/settings/appearance");
  await expect(page.getByRole("radiogroup", { name: "Colours" })).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "Layout" })).toHaveCount(0);
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(page.getByRole("radio", { name: "Slim side" })).toBeChecked();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Appearance");
});

test("a long email fits on a phone in every layout @mobile", async ({ page, signIn, backend }) => {
  const email = "omar.with.a.very.long.address.1798638460322@mail.example.com";
  const person = { ...JOB_SEEKER, email, me: { ...JOB_SEEKER.me, email } };
  backend.accounts = [person];
  await signIn(person);
  for (const layout of LAYOUTS) {
    await page.evaluate((l) => localStorage.setItem("orbittalent-layout", l), layout);
    await page.goto("/me/settings");
    await expect(page.getByText(email).first()).toBeVisible();
    expect(await sideways(page), layout).toBeLessThanOrEqual(0);
    const width = page.viewportSize()!.width;
    for (const box of await page.locator("main a, main section, main button").all()) {
      const at = await box.boundingBox();
      if (at && (await box.isVisible())) expect(at.x + at.width, layout).toBeLessThanOrEqual(width);
    }
  }
});
