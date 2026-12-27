import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

/**
 * Serious or critical WCAG 2.2 AA problems on the page, as "rule: help (count)".
 *
 * axe measures colour contrast as drawn, so text caught partway through a fade-in reads as
 * low contrast. On a slow CI machine the scan can start mid-fade, so wait until no
 * animation is running and no text is partly transparent first. Fully transparent text
 * (opacity 0, e.g. a section that fades in only when scrolled into view) is fine: axe
 * skips it as hidden.
 */
export async function seriousA11yProblems(page: Page): Promise<string[]> {
  await page.waitForFunction(() => {
    if (document.getAnimations().some((a) => a.playState === "running")) return false;
    return Array.from(document.querySelectorAll<HTMLElement>("[style*='opacity']")).every((el) => {
      const opacity = Number(el.style.opacity);
      return !(opacity > 0 && opacity < 1) || !el.textContent?.trim();
    });
  });
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.help} (${v.nodes.length})`);
}
