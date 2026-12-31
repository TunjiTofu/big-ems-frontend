import { type Locator, type Page, expect } from "@playwright/test";
import { addDays, todayInLagos } from "../../lib/dates";
import { formatDate } from "../../lib/format";
import { check, choose, section, signInAs, test } from "./helpers";

const main = (page: Page) => page.getByRole("main");
const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const button = (within: Page | Locator, name: string | RegExp) => within.getByRole("button", { name, exact: true });
const link = (page: Page, name: string | RegExp) => main(page).getByRole("link", { name, exact: true }).locator("visible=true").first();
const refused = (page: Page) => page.getByText("You do not have permission to open this page.");
const soon = (days: number) => formatDate(addDays(todayInLagos(), days));
const title = (page: Page, name: string | RegExp) => expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
const menu = async (page: Page, item: string) => {
  await button(page, "More actions").click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
};
const accountOf = async (page: Page, id: string) => (await (await page.request.get(`/api/v1/admin/accounts/${id}`)).json()).data;

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/v1/dev/reset")).status()).toBe(204);
});

test("a role is given with an end date, checked first, and works at once", async ({ page }, { project }) => {
  await signInAs(page, "demo-admin");
  await page.goto("/admin/users");
  await expect(main(page).getByRole("table").or(main(page).getByRole("list")).first()).toBeVisible();
  await check(page, "users", project.name);
  const { name } = await accountOf(page, "demo-staff");
  await main(page).getByRole("searchbox").fill(name);
  await link(page, name).click();
  await title(page, name);
  await expect(section(page, "What this person can do").getByText("Request leave", { exact: true })).toBeVisible();
  await check(page, "account", project.name);

  await button(page, "Give a role").click();
  const dialog = page.getByRole("dialog");
  await button(dialog, "Give role").click();
  await expect(dialog.getByText("Choose a role.").first()).toBeVisible();
  await choose(dialog, "Role", "Central Store Officer");
  await dialog.getByRole("combobox", { name: "It covers" }).fill("Supermarket");
  await page.getByRole("option", { name: "Supermarket" }).first().click();
  await dialog.getByLabel("Last day (optional)", { exact: true }).fill(soon(-1));
  await expect(dialog.getByText(/This date is in the past/)).toBeVisible();
  await dialog.getByLabel("Last day (optional)", { exact: true }).fill(soon(14));
  await button(dialog, "Give role").click();
  await expect(status(page, `${name} now has the role Central Store Officer.`)).toBeFocused();
  await expect(section(page, "Roles").getByText(`Supermarket, until ${soon(14)}`)).toBeVisible();

  await button(page, "End role Central Store Officer, Supermarket").click();
  await button(page.getByRole("alertdialog"), "End role").click();
  await expect(status(page, `${name} no longer has the role Central Store Officer.`)).toBeVisible();
  await expect(section(page, "Roles").getByText("Roles that have ended (1)")).toBeVisible();
});

test("conflicting roles need a written reason, and sensitive access needs a second Super Admin", async ({ page }, { project }) => {
  test.setTimeout(120_000);
  await signInAs(page, "demo-admin");
  const { name } = await accountOf(page, "demo-hod");
  await page.goto("/admin/users/demo-hod");
  await button(page, "Give a role").click();
  const dialog = page.getByRole("dialog");
  await choose(dialog, "Role", "Internal Auditor");
  await dialog.getByRole("combobox", { name: "It covers" }).fill("Babcock Investment Group");
  await page.getByRole("option", { name: "Babcock Investment Group", exact: true }).click();
  await expect(dialog.getByText(/^Another Super Admin has to approve this/)).toBeVisible();
  await check(page, "give-role", project.name);
  await button(dialog, "Ask for approval").click();
  await expect(status(page, /^This waits for another Super Admin/)).toBeVisible();
  await expect(section(page, "Roles").getByText("Waiting for a second Super Admin")).toBeVisible();

  await page.goto("/admin/access-changes");
  await expect(page.getByText("You asked for this, so another Super Admin has to decide it.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Approve: .* the role Internal Auditor/ })).toHaveCount(0);

  await signInAs(page, "demo-admin-2");
  await page.goto("/admin/access-changes");
  await check(page, "access-changes", project.name);
  const what = `Give ${name} the role Internal Auditor`;
  await button(page, `Approve: ${what}`).click();
  await button(page.getByRole("dialog"), "Approve").click();
  await expect(status(page, `Approved: ${what}.`)).toBeVisible();
  expect((await accountOf(page, "demo-hod")).roles).toContain("Internal Auditor");
});

test("a role is copied, changed and shown with its effect before it is saved", async ({ page }, { project }) => {
  test.setTimeout(120_000);
  await signInAs(page, "demo-admin");
  await page.goto("/admin/roles");
  await expect(link(page, "Central Store Officer")).toBeVisible();
  await check(page, "roles", project.name);
  await link(page, "Central Store Officer").click();
  await title(page, "Central Store Officer");
  await menu(page, "Copy role");
  await title(page, "Add a role");
  await expect(page.getByRole("combobox", { name: "Start from" })).toHaveValue("A copy of Central Store Officer");
  await page.getByLabel("Name", { exact: true }).fill("Night storekeeper");
  // Ticking an action of a menu ticks View with it.
  await page.getByRole("checkbox", { name: "Edit: Spending limits" }).check();
  await expect(page.getByRole("checkbox", { name: "View: Spending limits" })).toBeChecked();
  await page.getByRole("checkbox", { name: "View: Spending limits" }).uncheck();
  await expect(page.getByRole("checkbox", { name: "Edit: Spending limits" })).not.toBeChecked();
  await check(page, "role-editor", project.name);
  await button(page, "Add role").click();
  await expect(status(page, /^The role Night storekeeper is added/)).toBeVisible();
  await menu(page, "Delete role");
  await button(page.getByRole("alertdialog"), "Delete role").click();
  await expect(status(page, "The role Night storekeeper is deleted.")).toBeVisible();

  await link(page, "Unit Manager").click();
  await title(page, "Unit Manager");
  await expect(section(page, "Retiring this role")).toBeVisible();
  await link(page, "Change role").click();
  await title(page, "Change Unit Manager");
  await page.getByRole("checkbox", { name: "View: Audit log" }).check();
  await button(page, "See what changes").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/people hold this role\. Their access changes at once\./)).toBeVisible();
  await expect(dialog.getByText("Some people would then hold access that should not be with one person.").or(dialog.getByRole("heading", { name: "Added" })).first()).toBeVisible();
  await check(page, "role-change", project.name);
  await button(dialog, "Save role").click();
  await expect(status(page, "The role Unit Manager is changed.")).toBeVisible();
  await expect(section(page, "History").getByText("Added: View the audit log")).toBeVisible();
});

test("a person is invited, blocked and unblocked, and nobody changes their own access", async ({ page }, { project }) => {
  await signInAs(page, "demo-admin");
  await page.goto("/admin/users/new");
  await button(page, "Send invitation").click();
  await expect(page.getByRole("alert").filter({ hasText: "There are 5 problems with this form." })).toBeVisible();
  await page.getByLabel("Full name").fill("Dean Test Person");
  await page.getByLabel("Email address").fill("dean.test@example.com");
  await page.getByLabel("Job title").fill("Dean");
  await page.getByRole("combobox", { name: "Works at" }).fill("Sample department A");
  await page.getByRole("option", { name: /Sample department A/ }).click();
  await choose(page, "Role", "Dean");
  await check(page, "invite", project.name);
  await button(page, "Send invitation").click();
  await expect(status(page, /^Dean Test Person is invited by email/)).toBeVisible();
  await menu(page, "Block account");
  await page.getByRole("dialog").getByLabel("Reason").fill("Left the university");
  await button(page.getByRole("dialog"), "Block account").click();
  await expect(page.getByText("Reason: Left the university")).toBeVisible();
  await menu(page, "Unblock account");
  await expect(status(page, "Dean Test Person can sign in again.")).toBeVisible();

  await page.goto("/admin/users/demo-admin");
  await expect(page.getByText("You cannot change your own access. Ask another Super Admin.")).toBeVisible();
  await expect(button(page, "Give a role")).toHaveCount(0);
});

test("a unit is added from a template by keyboard, then gets a department", async ({ page }, { project }) => {
  await signInAs(page, "demo-admin");
  await page.goto("/admin/organisation");
  await expect(link(page, "Supermarket")).toBeVisible();
  await check(page, "organisation", project.name);
  await link(page, "Add a unit").focus();
  await page.keyboard.press("Enter");
  await title(page, "Add a unit");
  await expect(page.getByRole("radio", { name: /^Retail/ })).toBeEnabled();
  await button(page, "Continue").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Choose the kind of unit.")).toBeVisible();
  await page.getByRole("radio", { name: /^Retail/ }).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Name and days" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.type("Pharmacy");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Departments" })).toBeFocused();
  await page.getByLabel("Department 3", { exact: true }).fill("Checkout");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Another department has this name. Change one of them.")).toBeVisible();
  await page.getByLabel("Department 3", { exact: true }).fill("Dispensary");
  await expect(page.getByText("Another department has this name. Change one of them.")).toBeHidden();
  await check(page, "new-unit", project.name);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Unit Manager" })).toBeFocused();
  await button(page, "Continue").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Check", exact: true })).toBeFocused();
  await button(page, "Add unit").focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Pharmacy" });
  await expect(dialog).toBeVisible();
  await button(dialog, "Add a department").click();
  await page.getByRole("dialog").getByLabel("Name").fill("Night desk");
  await page.keyboard.press("Enter");
  await expect(status(page, "Night desk is now a department of Pharmacy.")).toBeVisible();
  await link(page, "Night desk").click();
  await button(page.getByRole("dialog"), "Close").first().click();
  await button(page.getByRole("alertdialog"), "Close it").click();
  await expect(status(page, "Night desk is closed.")).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Night desk" })).toHaveCount(0);
});

test.describe("rules", () => {
  // The API refuses a rule that covers what another one covers.
  test.use({ allowConsoleErrors: true });
  test("the rule builder reads as a sentence, warns about gaps and tests a request", async ({ page }, { project }) => {
    test.setTimeout(120_000);
    await signInAs(page, "demo-admin");
    await page.goto("/admin/approvals");
    await expect(main(page).getByText("When a requisition from any unit is between ₦0 and ₦100,000, it goes to Unit Manager, then Group Finance.")).toBeVisible();
    const form = page.getByRole("form", { name: "Test a request" });
    await form.getByRole("combobox", { name: "From" }).fill("Supermarket");
    await page.getByRole("option", { name: "Supermarket" }).first().click();
    await form.getByLabel("Amount").fill("100001");
    await button(form, "Show the route").click();
    const route = section(page, "Test a request").getByRole("listitem");
    await expect(route).toHaveCount(3);
    await expect(route.last()).toContainText("Group MD");
    await check(page, "approval-rules", project.name);

    await button(page, /^Change: When a requisition from any unit is between ₦0 and ₦100,000/).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("and (optional)").fill("90000");
    await check(page, "approval-rule", project.name);
    await button(dialog, "Save rule").click();
    await expect(status(page, /There are warnings below/)).toBeVisible();
    await expect(page.getByText("No rule covers requisitions from ₦90,000.01 to ₦100,000.")).toBeVisible();

    await button(page, "Add a rule").click();
    await dialog.getByLabel("is between (optional)").fill("80000");
    await dialog.getByLabel("and (optional)").fill("70000");
    await choose(dialog, "First", "Unit Manager");
    await button(dialog, "Add rule").click();
    await expect(dialog.getByText("Enter ₦80,000 or more.").first()).toBeVisible();
    await dialog.getByLabel("and (optional)").fill("85000");
    await button(dialog, "Add rule").click();
    await expect(dialog.getByRole("alert").filter({ hasText: "Another rule already covers some of these requests." })).toBeVisible();
  });
});

test("people are checked every three months, one by one or together", async ({ page }, { project }) => {
  await signInAs(page, "demo-admin");
  await page.goto("/admin/access-reviews");
  await expect(page.getByRole("progressbar", { name: "People checked" })).toBeVisible();
  await check(page, "access-reviews", project.name);
  await page.getByRole("checkbox", { name: /^Everyone on this page/ }).check();
  await button(page, /^Confirm access of \d+$/).click();
  await expect(status(page, /^The access of \d+ people is confirmed\.$/)).toBeVisible();
  await page.getByRole("link", { name: /^Sensitive\s*\d/ }).click();
  await main(page).getByRole("button", { name: /^Check / }).locator("visible=true").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "No, it has to change" }).check();
  await button(dialog, "Save check").click();
  await expect(dialog.getByText("Write what has to change.").first()).toBeVisible();
  await dialog.getByLabel("Note").fill("Moved to another unit");
  await button(dialog, "Save check").click();
  await expect(status(page, /Now change their roles on their account page/)).toBeVisible();
});

test("the audit log shows values before and after, and the settings are kept", async ({ page }, { project }) => {
  await signInAs(page, "demo-admin");
  await page.goto("/admin/settings");
  const days = page.getByLabel("Days a deleted file stays in the recycle bin");
  await days.fill("0");
  await days.blur();
  await expect(page.getByText("Enter 1 or more.")).toBeVisible();
  await days.fill("45");
  await check(page, "system-settings", project.name);
  await button(page, /^Save/).click();
  await expect(status(page, "The system settings are saved.")).toBeVisible();

  await page.goto("/admin/audit");
  await choose(page, "Module", "Settings");
  await main(page).getByRole("button", { name: /^Details: System settings changed/ }).locator("visible=true").first().click();
  const dialog = page.getByRole("dialog", { name: "System settings changed" });
  await expect(dialog.getByRole("list", { name: "Values before and after" })).toContainText("Before30After45");
  await check(page, "audit-entry", project.name);
  await button(dialog, "Close").click();
  await choose(page, "Module", "All modules");
  await page.getByLabel("To", { exact: true }).fill(soon(1));
  await expect(page.getByText(/This date is in the future/)).toBeVisible();
  await page.getByLabel("To", { exact: true }).fill(soon(0));
  await check(page, "audit", project.name);
  const download = page.waitForEvent("download");
  await button(page, "Export CSV").click();
  expect((await download).suggestedFilename()).toBe("audit-log.csv");
  expect((await page.request.delete("/api/v1/audit-log/AU-1")).status()).toBeGreaterThanOrEqual(404);
});

test.describe("typed addresses", () => {
  test.use({ allowConsoleErrors: true });
  const PAGES = ["organisation", "organisation/new", "users", "users/new", "users/demo-hr", "roles", "roles/new", "roles/staff", "roles/staff/edit", "access-changes", "access-reviews", "approvals", "settings", "audit"];
  test("nobody else reaches the admin screens", async ({ page }) => {
    test.setTimeout(180_000);
    await signInAs(page, "demo-unit-manager");
    for (const path of PAGES) {
      await page.goto(`/admin/${path}`);
      await expect(refused(page), path).toBeVisible();
    }
    // The Auditor reads the log and changes nothing.
    await signInAs(page, "demo-auditor");
    await page.goto("/admin/audit");
    await expect(button(page, "Export CSV")).toBeVisible();
    for (const path of ["users/new", "roles/new", "organisation/new"]) {
      await page.goto(`/admin/${path}`);
      await expect(refused(page), path).toBeVisible();
    }
  });
});
