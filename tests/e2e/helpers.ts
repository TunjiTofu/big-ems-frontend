import AxeBuilder from "@axe-core/playwright";
import { type Locator, type Page, test as base, expect } from "@playwright/test";

/** Fails a test when the page logs an error, unless the test expects failing requests. */
export const test = base.extend<{ allowConsoleErrors: boolean; consoleCheck: void }>({
  allowConsoleErrors: [false, { option: true }],
  consoleCheck: [
    async ({ page, allowConsoleErrors }, use) => {
      const problems: string[] = [];
      page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
      page.on("pageerror", (error) => problems.push(error.message));
      await use();
      if (!allowConsoleErrors) expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

/** Signs in through the API and accepts the privacy notice, for tests about something else. */
export async function signInAs(page: Page, personId: string) {
  // Leave the last person's page first. Else it goes on loading as the new person, who may be refused.
  await page.goto("about:blank");
  expect((await page.request.post("/api/v1/session", { data: { personId } })).ok()).toBe(true);
  expect((await page.request.post("/api/v1/me/privacy-notice")).ok()).toBe(true);
}

export async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

export async function expectAccessible(page: Page, within?: string) {
  const axe = new AxeBuilder({ page });
  const { violations } = await (within ? axe.include(within) : axe).analyze();
  const serious = violations.filter(({ impact }) => impact === "serious" || impact === "critical");
  expect(serious.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target.join(" ")) }))).toEqual([]);
}

export const shot = (page: Page, name: string, project: string) => page.screenshot({ path: `test-results/screens/${name}-${project}.png`, fullPage: true });
export async function check(page: Page, name: string, project: string) {
  await expectNoSidewaysScroll(page);
  // Colours are half mixed while something fades in.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished)));
  await expectAccessible(page);
  await shot(page, name, project);
}
export const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

/** Types into a dropdown and picks the choice. */
export async function choose(within: Page | Locator, label: string, option: string, index = 0) {
  const box = within.getByRole("combobox", { name: label }).nth(index);
  await box.fill(option);
  const page = "page" in within ? within.page() : within;
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(box).toHaveValue(option);
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(box).not.toHaveAttribute("aria-invalid", "true");
}
