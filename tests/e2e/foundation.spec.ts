import { expect } from "@playwright/test";
import { expectAccessible, expectNoSidewaysScroll, test } from "./helpers";

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/v1/dev/reset")).status()).toBe(204);
});

for (const path of ["/sign-in", "/dev/tokens"]) {
  test(`${path} fits the screen and has no serious accessibility issues`, async ({ page }, testInfo) => {
    await page.goto(path);
    await expect(page.getByText("Central Store Officer")).toBeVisible();
    await expectNoSidewaysScroll(page);
    await expectAccessible(page);
    const name = path === "/sign-in" ? "sign-in" : "tokens";
    await page.screenshot({ path: `test-results/screens/${name}-${testInfo.project.name}.png`, fullPage: true });
  });
}

test.describe("with failing requests", () => {
  test.use({ allowConsoleErrors: true });

  test("shows loading, then an error with a retry that works by keyboard", async ({ page }) => {
  await page.goto("/dev/tokens?__delay=700&__fail=500");
  await expect(page.getByText("Loading demo people…")).toBeVisible();
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible();
  const again = page.waitForResponse((response) => response.url().includes("/session/people"));
  await retry.focus();
  await page.keyboard.press("Enter");
  expect((await again).status()).toBe(500);
  });
});

test("draws the naira sign in Inter", async ({ page }) => {
  await page.goto("/dev/tokens");
  const loaded = await page.evaluate(async () => {
    const family = getComputedStyle(document.body).fontFamily.split(",")[0];
    return (await document.fonts.load(`16px ${family}`, "₦")).length;
  });
  expect(loaded).toBeGreaterThan(0);
});

test("a change made in one role is visible in another", async ({ request }) => {
  const signIn = (personId: string) => request.post("/api/v1/session", { data: { personId } });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());

  await signIn("demo-guest-house-manager");
  const change = await request.post("/api/v1/voucher-prices/lunch/changes", { data: { amount: 100, validFrom: today } });
  expect(change.status()).toBe(201);

  await signIn("demo-finance");
  const { data } = await (await request.get("/api/v1/voucher-prices")).json();
  expect(data.find((item: { id: string }) => item.id === "lunch").price).toBe(100);
  expect((await request.post("/api/v1/voucher-prices/lunch/changes", { data: { amount: 1, validFrom: today } })).status()).toBe(403);

  await request.delete("/api/v1/session");
  expect((await request.get("/api/v1/me")).status()).toBe(401);
});
