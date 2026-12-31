import { expect } from "@playwright/test";
import { choose, expectAccessible, expectNoSidewaysScroll, signInAs, test } from "./helpers";

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/v1/dev/reset")).status()).toBe(204);
});

const isPhone = (project: string) => project === "phone";

test("signs in as a demo person, returns to the page asked for, and signs out", async ({ page }, { project }) => {
  await page.goto("/leave/calendar?month=2027-01");
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await page.getByRole("button", { name: /^Staff/ }).click();
  await expect(page).toHaveURL(/\/leave\/calendar\?month=2027-01$/);

  const notice = page.getByRole("dialog", { name: "How BIG-EMS uses your information" });
  await expect(notice).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "I have read this" }).click();
  await expect(notice).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Leave calendar" })).toBeVisible();
  await expect(notice).toBeHidden();

  const profile = isPhone(project.name) ? page.getByRole("button", { name: "Profile" }) : page.getByRole("banner").getByRole("button").last();
  await profile.click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/leave");
  await expect(page).toHaveURL(/\/sign-in\?next=/);
});

test("never sends people outside the app after sign-in", async ({ page }) => {
  await page.goto("/sign-in?next=//example.com");
  await page.getByRole("button", { name: /^Group HR/ }).click();
  await page.getByRole("button", { name: "I have read this" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
});

test("shows each role only its own modules", async ({ page }, { project }) => {
  const expected: [string, string[], string[]][] = [
    ["demo-staff", ["My leave", "My appraisal", "Requisitions", "Files"], ["Staff", "Guest vouchers", "Users", "Audit log"]],
    ["demo-auditor", ["Staff", "Leave", "Guest vouchers", "Users", "Audit log"], ["My leave", "Admin"]],
    ["demo-requester", ["Guest vouchers"], ["Files", "Requisitions", "Users", "Audit log"]],
  ];
  for (const [person, shown, hidden] of expected) {
    await signInAs(page, person);
    await page.goto("/");
    if (isPhone(project.name)) await page.getByRole("button", { name: "Modules" }).click();
    const menu = isPhone(project.name) ? page.getByRole("dialog", { name: "Modules" }) : page.getByRole("navigation", { name: "Main" });
    for (const name of shown) await expect(menu.getByRole("link", { name, exact: true })).toBeVisible();
    for (const name of hidden) await expect(menu.getByRole("link", { name, exact: true })).toHaveCount(0);
  }
});

test("lists every admin screen in the menu, without tabs", async ({ page }, { project }) => {
  const screens = ["Users", "Roles", "Sensitive access", "Access reviews", "Organisation", "Approval rules", "Notification events", "System settings", "Audit log"];
  await signInAs(page, "demo-admin");
  await page.goto("/admin/roles");
  await expect(page.getByRole("heading", { level: 1, name: "Roles" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Admin" })).toHaveCount(0);
  const openMenu = async () => {
    if (isPhone(project.name)) await page.getByRole("button", { name: "Modules" }).click();
    return isPhone(project.name) ? page.getByRole("dialog", { name: "Modules" }) : page.getByRole("navigation", { name: "Main" });
  };
  const menu = await openMenu();
  for (const name of screens) await expect(menu.getByRole("link", { name, exact: true })).toBeVisible();
  if (!isPhone(project.name)) await expect(menu.getByRole("link", { name: "Roles" })).toHaveAttribute("aria-current", "page");
  await expectAccessible(page);
  await page.screenshot({ path: `test-results/screens/admin-menu-${project.name}.png` });
  await menu.getByRole("link", { name: "Audit log" }).press("Enter");
  await expect(page).toHaveURL(/\/admin\/audit$/);
  await expect(page.getByRole("heading", { level: 1, name: "Audit log" })).toBeVisible();
  if (!isPhone(project.name)) await expect(menu.getByRole("link", { name: "Audit log" })).toBeInViewport();
});

test("refuses a screen reached by typing its address", async ({ page }) => {
  await signInAs(page, "demo-staff");
  for (const path of ["/staff", "/admin/audit", "/leave/team", "/requisitions/limits", "/vouchers"]) {
    await page.goto(path);
    await expect(page.getByText("You do not have permission to open this page.")).toBeVisible();
  }
  await page.goto("/nowhere");
  await expect(page.getByText("This page does not exist.")).toBeVisible();
});

test("gives signatories a shell with two lists and no modules", async ({ page }, { project }) => {
  await signInAs(page, "demo-dean");
  await page.goto("/");
  await expect(page).toHaveURL(/\/approvals$/);
  await expect(page.getByRole("link", { name: /^Waiting for you\s+1 waiting on you$/ })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Signed" }).click();
  await expect(page.getByRole("link", { name: "Signed" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Home", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Search" })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
  await page.screenshot({ path: `test-results/screens/signatory-${project.name}.png` });
});

test("the shell fits, is accessible and shows what waits on you", async ({ page }, { project }) => {
  await signInAs(page, "demo-unit-manager");
  for (const [path, name] of [["/", "home"], ["/leave", "module"]]) {
    await page.goto(path);
    const approvals = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Approvals\s+3 waiting on you$/ });
    await expect(approvals).toBeVisible();
    await expectNoSidewaysScroll(page);
    await expectAccessible(page);
    await page.screenshot({ path: `test-results/screens/shell-${name}-${project.name}.png` });
  }
});

test("works by keyboard: skip link, search and module screens", async ({ page }) => {
  await signInAs(page, "demo-hr");
  await page.goto("/leave");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#content")).toBeFocused();

  await page.getByRole("button", { name: "Search" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("searchbox", { name: "Search" })).toBeFocused();
  await page.keyboard.type("leave settings");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/leave\/settings$/);
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Leave" }).getByRole("link", { name: "Leave settings" })).toHaveAttribute("aria-current", "page");
});

test("remembers the sidebar and the unit", async ({ page }, { project }) => {
  test.skip(project.name !== "desktop", "Only desktop can collapse the sidebar.");
  await signInAs(page, "demo-md");
  await page.goto("/");
  const sidebar = page.getByRole("complementary");
  expect((await sidebar.boundingBox())?.width).toBe(248);
  await page.getByRole("button", { name: "Collapse menu" }).click();
  await expect.poll(async () => (await sidebar.boundingBox())?.width).toBe(72);
  await choose(page, "Unit", "Bookshop");
  await page.reload();
  const unit = page.getByRole("combobox", { name: "Unit" });
  await expect(unit).toHaveValue("Bookshop");
  expect((await sidebar.boundingBox())?.width).toBe(72);

  // The next person starts with all units.
  await expect(sidebar.getByRole("link", { name: "Profile" })).toHaveAttribute("href", "/profile");
  await sidebar.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: /^Group HR/ }).click();
  await page.getByRole("button", { name: "I have read this" }).click();
  await expect(unit).toHaveValue("All units");
});

test("warns two minutes before signing an idle person out, then brings them back", async ({ page }) => {
  await signInAs(page, "demo-staff");
  await page.clock.install();
  await page.goto("/files/bin");
  // The unread count arrives only once the page is interactive.
  await expect(page.getByRole("link", { name: /1 unread$/ })).toBeVisible();
  const { data: me } = await (await page.request.get("/api/v1/me")).json();
  const warning = page.getByRole("alertdialog", { name: "Are you still there?" });

  await page.clock.fastForward((me.idleSignOutMinutes - 1) * 60_000);
  await expect(warning).toBeVisible();
  await warning.getByRole("button", { name: "Stay signed in" }).click();
  await expect(warning).toBeHidden();

  await page.clock.fastForward((me.idleSignOutMinutes + 1) * 60_000);
  await expect(page).toHaveURL(/\/sign-in\?.*reason=idle/);
  await expect(page.getByText("You were signed out because")).toBeVisible();
  await page.getByRole("button", { name: /^Staff/ }).click();
  await expect(page).toHaveURL(/\/files\/bin$/);
});

test.describe("with failing requests", () => {
  test.use({ allowConsoleErrors: true });

  test("sign-in shows loading, then an error with a retry", async ({ page }) => {
  await page.goto("/sign-in?__delay=700&__fail=500");
  await expect(page.getByText("Loading demo people")).toBeAttached();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});
});
