import { expect } from "@playwright/test";
import { check, choose, section, signInAs, test } from "./helpers";

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/v1/dev/reset")).status()).toBe(204);
});

test("home answers what needs me and what is happening with my requests", async ({ page }, { project }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/");
  await expect(section(page, "Needs your action")).toContainText("Nothing is waiting on you.");
  await expect(section(page, "My requests")).toContainText("Step 1 of 3 · With Supervisor");
  await expect(section(page, "My requests")).toContainText("Returned by Unit Manager");
  await expect(section(page, "Quick actions").getByRole("link")).toHaveText(["Request leave", "New requisition", "Upload file"]);
  await expect(section(page, "My appraisal")).toContainText("Your turn");
  await expect(section(page, "Away this week")).toHaveCount(0);
  await check(page, "home-staff", project.name);

  await section(page, "My requests").getByRole("link", { name: "Leave request LV-0022" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Leave request LV-0022" })).toBeAttached();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await check(page, "request-page", project.name);
});

for (const [person, shown, hidden] of [
  ["demo-md", ["Away this week", "Overdue appraisals"], ["Vouchers to settle"]],
  ["demo-finance", ["Vouchers to settle"], ["Away this week"]],
  ["demo-admin", ["Notices"], ["My requests", "Quick actions", "Leave balance"]],
] as const) {
  test(`home shows ${person} the right parts`, async ({ page }, { project }) => {
    await signInAs(page, person);
    await page.goto("/");
    for (const name of shown) await expect(section(page, name)).toBeVisible();
    for (const name of hidden) await expect(section(page, name)).toHaveCount(0);
    await check(page, `home-${person}`, project.name);
  });
}

test("an approver works through the inbox by keyboard", async ({ page }, { project }) => {
  await signInAs(page, "demo-unit-manager");
  await page.goto("/approvals");
  const list = page.getByRole("list", { name: "Approvals" });
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await check(page, "approvals-list", project.name);

  await list.getByRole("link", { name: "Requisition RQ-0030" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/item=RQ-0030/);
  const title = page.getByRole("heading", { name: "Requisition RQ-0030" });
  await expect(title).toBeVisible();
  if (project.name !== "desktop") await expect(title).toBeFocused();
  await expect(page.getByText("₦160,000")).toBeVisible();
  await check(page, "approvals-requisition", project.name);

  await page.getByRole("button", { name: "Approve" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("It then goes to");
  await dialog.getByRole("button", { name: "Approve ₦310,000" }).focus();
  await page.keyboard.press("Enter");
  const message = page.getByText(/^Requisition RQ-0030 approved\. It is now with .*Group Finance\.$/);
  await expect(message).toBeFocused();
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("link", { name: /^Approvals\s+2 waiting on you$/ })).toBeVisible();

  await page.getByRole("link", { name: /^Done by me/ }).click();
  await expect(page).toHaveURL(/tab=done/);
  await expect(list.getByRole("link").first()).toHaveText("Requisition RQ-0030");
  await page.goBack();
  await expect(page).not.toHaveURL(/tab=done/);
  await expect(list.getByRole("listitem")).toHaveCount(2);
});

test("filters live in the address, are named when nothing matches, and can be cleared", async ({ page }) => {
  await signInAs(page, "demo-unit-manager");
  await page.goto("/approvals?type=leave");
  await expect(page.getByRole("list", { name: "Approvals" }).getByRole("listitem")).toHaveCount(1);
  await choose(page, "Waiting", "More than 7 days");
  await expect(page.getByText("Nothing matches these filters: Type: Leave request, Age: more than 7 days.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("list", { name: "Approvals" }).getByRole("listitem")).toHaveCount(3);
});


test("a signatory decides on one voucher", async ({ page }, { project }) => {
  await signInAs(page, "demo-dean");
  await page.goto("/approvals?item=GV-0052");
  await expect(page.getByRole("button", { name: "Decline" })).toBeInViewport();
  await expect(page.getByText("₦305,000").filter({ visible: true }).last()).toBeAttached();
  await expect(page.getByText("Grand total", { exact: true }).first()).toBeInViewport();
  await page.screenshot({ path: `test-results/screens/voucher-first-screen-${project.name}.png`, caret: "initial" });
  await check(page, "voucher", project.name);
  await page.getByRole("button", { name: "Return" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Return ₦305,000" }).click();
  await expect(dialog.getByLabel("Comment")).toBeFocused();
  await dialog.getByLabel("Comment").fill("Please check the dates.");
  await dialog.getByRole("button", { name: "Return ₦305,000" }).click();
  await expect(page.getByText(/^Guest voucher GV-0052 returned to /)).toBeVisible();
  await expect(page.getByText("Nothing is waiting on you.")).toBeVisible();
  await page.getByRole("link", { name: "Signed" }).click();
  await expect(page.getByRole("link", { name: "Guest voucher GV-0052" })).toBeVisible();
});

test("Group HR assigns a deputy, the approver sees it, and Group HR ends it", async ({ page }, { project }) => {
  await signInAs(page, "demo-hr");
  await page.goto("/profile");
  const card = section(page, "Assign deputies");
  await expect(card).toContainText("Nobody has a deputy now.");
  await card.getByRole("button", { name: "Assign a deputy" }).click();
  await card.getByRole("button", { name: "Save deputy" }).click();
  await expect(card.getByRole("alert")).toContainText("There are 4 problems with this form.");
  await expect(card.getByLabel("Approver who is away")).toBeFocused();
  await check(page, "profile-deputy-errors", project.name);

  await card.getByLabel("Approver who is away").fill("Gbenga Garbaniyo");
  await page.getByRole("option", { name: /Gbenga Garbaniyo/ }).click();
  await expect(card.getByLabel("Leave requests")).toBeChecked();
  await expect(card.getByLabel("Guest vouchers")).toHaveCount(0);
  await card.getByLabel("Deputy", { exact: true }).fill("Halima Ibekwusi");
  await page.getByRole("option", { name: /Halima Ibekwusi/ }).click();
  const typed = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos" }).format(new Date());
  await card.getByLabel("Start date").fill(typed);
  await card.getByLabel("End date").fill(typed);
  await card.getByRole("button", { name: "Save deputy" }).click();
  await expect(card.getByText(/^Halima Ibekwusi is now approving for Gbenga Garbaniyo, until/)).toBeVisible();
  await check(page, "profile-assign-deputies", project.name);

  await signInAs(page, "demo-unit-manager");
  await page.goto("/profile");
  const mine = section(page, "Deputy for approvals");
  await expect(mine).toContainText("Halima Ibekwusi");
  await expect(mine.getByRole("button")).toHaveCount(0);
  await expect(page.getByText(/^Halima Ibekwusi is approving for you until/)).toBeVisible();
  await check(page, "profile", project.name);

  await signInAs(page, "demo-hr");
  await page.goto("/profile");
  await card.getByRole("button", { name: /^End now/ }).click();
  await expect(card.getByText(/^Halima Ibekwusi is no longer the deputy for/)).toBeVisible();
  await expect(card).toContainText("Nobody has a deputy now.");
});

test("a person asks for a correction and turns on SMS", async ({ page }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/profile");
  await expect(section(page, "Deputy for approvals")).toHaveCount(0);
  await page.getByRole("button", { name: "Request a correction" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(dialog.getByLabel("What is wrong?")).toBeFocused();
  await choose(dialog, "What is wrong?", "Job title");
  await expect(dialog.getByText("Choose what is wrong.")).toHaveCount(0);
  await dialog.getByLabel("What should it say?").fill("Senior Attendant");
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByText("Sent to Group HR.")).toBeVisible();
  await expect(section(page, "My details")).toContainText("Job title: Senior Attendant");

  const card = section(page, "How you are notified");
  await expect(card).toContainText("Always on, sent to");
  await expect(card.getByRole("checkbox")).toHaveCount(1);
  await card.getByLabel("Also send me text messages (SMS)").click();
  await expect(card.getByText("Saved. You will get text messages.")).toBeVisible();
  await page.reload();
  await expect(card.getByLabel("Also send me text messages (SMS)")).toBeChecked();
});

test("the Super Admin chooses which events notify people", async ({ page }, { project }) => {
  await signInAs(page, "demo-admin");
  await page.goto("/admin/notifications");
  const save = page.getByRole("button", { name: "Save events" });
  await expect(save).toBeDisabled();
  await page.getByLabel("A notice is published").uncheck();
  await save.click();
  await expect(page.getByText("The events are saved.")).toBeVisible();
  await check(page, "admin-notification-events", project.name);
  await page.reload();
  await expect(page.getByLabel("A notice is published")).not.toBeChecked();

  await signInAs(page, "demo-auditor");
  await page.goto("/admin/notifications");
  await expect(page.getByText("Only the Super Admin can change them.")).toBeVisible();
  await expect(save).toHaveCount(0);
  await expect(page.getByLabel("A notice is published")).toBeDisabled();

  await signInAs(page, "demo-hr");
  await page.goto("/admin/notifications");
  await expect(page.getByText("You do not have permission to open this page.")).toBeVisible();
});

test("notifications open their record and lose their unread mark", async ({ page }, { project }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/notifications");
  await expect(page.getByRole("link", { name: /^Unread: Requisition RQ-0028/ })).toBeVisible();
  await check(page, "notifications", project.name);
  await page.getByRole("link", { name: /^Unread: Requisition RQ-0028/ }).click();
  await expect(page).toHaveURL(/\/requisitions\/RQ-0028$/);
  await expect(page.getByText("Please add the size of the bulbs.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Notifications", exact: true })).toBeVisible();
  await page.goto("/notifications");
  await expect(page.getByRole("link", { name: /^Requisition RQ-0028/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark all as read" })).toHaveCount(0);
});


test.describe("with failing requests", () => {
  test.use({ allowConsoleErrors: true });
  test("says so when someone else acted first", async ({ page, browser }) => {
    await signInAs(page, "demo-unit-manager");
    await page.goto("/approvals?item=RQ-0029");
    await page.getByRole("button", { name: "Approve" }).click();

    // Group HR assigns a deputy elsewhere, who decides before this screen knows.
    const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
    await other.request.post("/api/v1/session", { data: { personId: "demo-hr" } });
    await other.request.post("/api/v1/delegations", { data: { approverId: "demo-unit-manager", deputyId: "demo-supervisor", startDate: today, endDate: today, modules: ["requisition"] } });
    await other.request.post("/api/v1/session", { data: { personId: "demo-supervisor" } });
    const { data } = await (await other.request.get("/api/v1/approvals/RQ-0029")).json();
    const stepId = data.steps.find((step: { state: string }) => step.state === "current").id;
    expect((await other.request.post("/api/v1/approvals/RQ-0029/decision", { data: { stepId, action: "approve", comment: "" } })).ok()).toBe(true);
    await other.close();

    await page.getByRole("dialog").getByRole("button", { name: /^Approve ₦/ }).click();
    await expect(page.getByText(/^Already approved by .* at /)).toBeVisible();
    await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  });

  test("a request that is not yours is refused by address", async ({ page }) => {
    await signInAs(page, "demo-staff");
    for (const path of ["/approvals/GV-0052", "/approvals?item=GV-0052"]) {
      await page.goto(path);
      await expect(page.getByText("You do not have permission to open this page.")).toBeVisible();
    }
  });

  test("every screen shows an error with a retry", async ({ page }) => {
    await signInAs(page, "demo-unit-manager");
    for (const path of ["/", "/approvals", "/approvals/RQ-0029", "/notifications", "/profile"]) {
      await page.goto(`${path}?__fail=422`);
      await expect(page.getByRole("button", { name: "Try again" }).first()).toBeVisible();
    }
  });
});
