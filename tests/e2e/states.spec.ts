import { type Page, expect } from "@playwright/test";
import { expectAccessible, expectNoSidewaysScroll, signInAs, test } from "./helpers";

// Every screen of stages 7 and 8, on a connection that is slow and then fails.
const SCREENS: [person: string, paths: string[]][] = [
  ["demo-auditor", ["/files", "/files?view=shared", "/files/bin", "/files/staff", "/files/reports"]],
  ["demo-admin", ["/admin/organisation", "/admin/organisation/new", "/admin/users", "/admin/users/demo-hr", "/admin/roles", "/admin/roles/new", "/admin/roles/unit_manager", "/admin/access-changes", "/admin/access-reviews", "/admin/approvals", "/admin/notifications", "/admin/settings", "/admin/audit"]],
];
const main = (page: Page) => page.getByRole("main");

test.describe("on a bad connection", () => {
  test.use({ allowConsoleErrors: true });
  for (const [person, paths] of SCREENS) {
    test(`${person} sees that a screen is loading, and can try again when it fails`, async ({ page }) => {
      test.setTimeout(300_000);
      await signInAs(page, person);
      for (const path of paths) {
        const address = `${path}${path.includes("?") ? "&" : "?"}__delay=900&__fail=500`;
        await page.goto(address, { waitUntil: "commit" });
        await expect(main(page).getByText(/^Loading/).first(), `${path} loading`).toBeAttached();
        await expect(main(page).getByRole("button", { name: "Try again" }).first(), `${path} failed`).toBeVisible({ timeout: 20_000 });
        await expectNoSidewaysScroll(page);
        await expectAccessible(page);
      }
    });
  }
});

test("a preview waits for a decision on a slow connection", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { effectiveType: "3g", saveData: false, addEventListener() {}, removeEventListener() {} }, configurable: true }));
  await signInAs(page, "demo-unit-manager");
  const { data } = await (await page.request.get("/api/v1/files?view=search&search=handbook")).json();
  const asked: string[] = [];
  page.on("request", (request) => request.url().includes("pdf") && !request.url().includes("_app") && asked.push(request.url()));
  await page.goto(`/files/item/${data[0].id}`);
  await expect(page.getByText(/^Your connection looks slow\. The preview is/)).toBeVisible();
  expect(asked.filter((url) => url.includes("worker"))).toEqual([]);
  await page.getByRole("button", { name: "Show the preview" }).click();
  await expect(page.getByRole("img", { name: /^Page 1\./ })).toBeVisible({ timeout: 20_000 });
});
