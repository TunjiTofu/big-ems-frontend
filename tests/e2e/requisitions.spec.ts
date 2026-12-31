import { type Locator, type Page, expect } from "@playwright/test";
import { addDays, todayInLagos } from "../../lib/dates";
import { formatDate } from "../../lib/format";
import { check, choose, section, signInAs, test } from "./helpers";

const main = (page: Page) => page.getByRole("main");
const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const soon = (days: number) => formatDate(addDays(todayInLagos(), days));
const file = { name: "receipt.png", mimeType: "image/png", buffer: Buffer.from("receipt") };

async function approve(page: Page, as: string, id: string, action = "Approve", comment?: string) {
  await signInAs(page, as);
  await page.goto(`/requisitions/${id}`);
  await page.getByRole("button", { name: action, exact: true }).click();
  const dialog = page.getByRole("dialog");
  if (comment) await dialog.getByRole("textbox").fill(comment);
  await dialog.getByRole("button", { name: new RegExp(`^${action}`) }).click();
  await expect(page.getByText(new RegExp(`^You (approved|returned) this request at`))).toBeVisible();
}

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/v1/dev/reset")).status()).toBe(204);
});

test("journey 3: a requisition is returned, corrected, approved and partly fulfilled", async ({ page }, { project }) => {
  test.setTimeout(180_000);
  await signInAs(page, "demo-staff");
  await page.goto("/requisitions");
  await check(page, "requisitions-mine", project.name);
  await main(page).getByRole("link", { name: "New requisition" }).click();
  await expect(page.getByRole("heading", { name: "Purchase" })).toBeVisible();
  await check(page, "requisition-types", project.name);
  await page.getByRole("link", { name: "Purchase" }).click();

  const form = page.getByRole("form", { name: "New requisition" });
  await expect(form).toBeVisible();
  await choose(form, "Budget line", "Shop supplies");
  await form.getByLabel("Needed by", { exact: true }).fill(soon(10));
  await form.getByLabel("Purpose").fill("Labels and brackets for the new shelves.");
  await choose(form, "Item", "Shelf labels");
  await expect(form.getByLabel("Measure")).toHaveValue("pack");
  await form.getByLabel("Quantity").fill("20");
  await form.getByRole("button", { name: "Add line" }).focus();
  await page.keyboard.press("Enter");
  await expect(form.getByRole("combobox", { name: "Item" }).nth(1)).toBeFocused();
  await page.keyboard.type("not listed");
  await page.keyboard.press("Enter");
  await form.getByLabel("Name of the item").fill("Shelf bracket, 30 cm");
  await form.getByLabel("Quantity").nth(1).pressSequentially("1o");
  await expect(form.getByRole("alert").filter({ hasText: "Only numbers can be typed here." })).toBeVisible();
  await form.getByLabel("Quantity").nth(1).pressSequentially("0");
  await expect(form.getByLabel("Quantity").nth(1)).toHaveValue("10");
  await form.getByLabel("Measure").nth(1).fill("piece");
  await form.getByLabel("Estimated unit cost").nth(1).fill("2000");
  const summary = page.getByRole("region", { name: "Your requisition" });
  if (project.name === "phone") await summary.getByRole("button", { name: "Show details" }).click();
  await expect(summary.getByText("This will go to: Unit Manager → Group Finance", { exact: true })).toBeVisible();
  await expect(summary.getByText("₦50,000", { exact: true })).toBeVisible();
  await form.getByLabel("Estimated unit cost").nth(1).fill("9000");
  await expect(summary.getByText("This will go to: Unit Manager → Group Finance → Group MD", { exact: true })).toBeVisible();
  await form.getByLabel("Estimated unit cost").nth(1).fill("2000");
  await expect(summary.getByText("This will go to: Unit Manager → Group Finance", { exact: true })).toBeVisible();
  await expect(form.getByText(/^Draft saved/)).toBeVisible();
  await check(page, "requisition-form", project.name);
  if (project.name === "phone") await summary.getByRole("button", { name: "Hide details" }).click();
  await form.getByRole("button", { name: "Submit requisition" }).focus();
  await page.keyboard.press("Enter");
  await expect(status(page, "Sent to Gbenga Garbaniyo, Unit Manager.")).toBeVisible();
  await expect(page).toHaveURL(/\/requisitions\/RQ-0035/);
  await check(page, "requisition-sent", project.name);

  await approve(page, "demo-unit-manager", "RQ-0035", "Return", "Please ask for 25 packs.");
  await signInAs(page, "demo-staff");
  await page.goto("/requisitions/RQ-0035");
  await page.getByRole("link", { name: "Change and send again" }).click();
  await expect(page.getByText("Please ask for 25 packs.")).toBeVisible();
  const change = page.getByRole("form", { name: "Change requisition" });
  await change.getByLabel("Quantity").first().fill("25");
  await check(page, "requisition-change", project.name);
  await change.getByRole("button", { name: "Send again" }).click();
  await expect(status(page, /^Sent to/)).toBeVisible();

  await approve(page, "demo-unit-manager", "RQ-0035");
  await approve(page, "demo-finance", "RQ-0035");
  await signInAs(page, "demo-store");
  await page.goto("/requisitions/RQ-0035");
  await page.getByRole("button", { name: "Record supply" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Shelf labels").fill("30");
  await dialog.getByLabel("Date supplied", { exact: true }).fill(soon(1));
  await dialog.getByRole("button", { name: "Record supply" }).click();
  await expect(dialog.getByText("Only 25 left to supply.").first()).toBeVisible();
  await expect(dialog.getByText(/This date is in the future/).first()).toBeVisible();
  await dialog.getByLabel("Shelf labels").fill("15");
  await dialog.getByLabel("Date supplied", { exact: true }).fill(soon(0));
  await dialog.getByLabel("Note").fill("The rest comes on Friday.");
  await check(page, "requisition-supply", project.name);
  await dialog.getByRole("button", { name: "Record supply" }).click();
  await expect(status(page, "The supply is recorded.")).toBeVisible();
  await expect(section(page, "Fulfilment").getByText("15 of 25 supplied, 10 to come")).toBeVisible();
  await check(page, "requisition-partly-fulfilled", project.name);

  // The person who asked sees it, and cannot record a supply.
  await signInAs(page, "demo-staff");
  await page.goto("/requisitions/RQ-0035");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Requisition RQ-0035");
  await expect(main(page).getByText("Partly fulfilled", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Record supply" })).toHaveCount(0);
});

test("journey 4: a cash advance is released and retired, and an overdue one blocks the next", async ({ page }, { project }) => {
  test.setTimeout(180_000);
  await signInAs(page, "demo-staff");
  await page.goto("/requisitions/new?type=advance");
  const form = page.getByRole("form", { name: "New requisition" });
  await choose(form, "Budget line", "Petty cash");
  await form.getByLabel("Amount").fill("20000");
  await form.getByLabel("Date you need the money", { exact: true }).fill(soon(0));
  await form.getByLabel("Retirement date", { exact: true }).fill(soon(-1));
  await expect(form.getByText(/This date is in the past/)).toBeVisible();
  await form.getByLabel("Retirement date", { exact: true }).fill(soon(7));
  await form.getByLabel("Purpose").fill("Fuel for the delivery van.");
  await check(page, "advance-form", project.name);
  await form.getByRole("button", { name: "Submit requisition" }).click();
  await expect(status(page, /^Sent to/)).toBeVisible();
  await approve(page, "demo-unit-manager", "RQ-0035");
  await approve(page, "demo-finance", "RQ-0035");

  await page.goto("/requisitions/advances");
  await expect(page.getByRole("link", { name: "RQ-0035" }).filter({ visible: true })).toBeVisible();
  await check(page, "advances-to-release", project.name);
  await page.getByRole("link", { name: "RQ-0035" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Mark as released" }).click();
  await check(page, "advance-release", project.name);
  await page.getByRole("dialog").getByRole("button", { name: "Mark as released" }).click();
  await expect(status(page, "₦20,000 is marked as released")).toBeVisible();

  await signInAs(page, "demo-staff");
  await page.goto("/requisitions/RQ-0035");
  await page.getByRole("link", { name: "Retire this advance" }).click();
  const retire = page.getByRole("form", { name: "Retire cash advance" });
  await retire.getByRole("button", { name: "Send to Group Finance" }).click();
  await expect(retire.getByRole("alert").getByText("There are 4 problems with this form.")).toBeVisible();
  await retire.getByLabel("What was bought").fill("Diesel, 15 litres");
  await retire.getByLabel("Date on the receipt", { exact: true }).fill(soon(0));
  await retire.getByLabel("Amount").fill("17500");
  await retire.locator("input[type=file]").first().setInputFiles(file);
  await expect(retire.getByText(/^Uploaded/)).toBeVisible();
  const summary = page.getByRole("region", { name: "Your advance" });
  await expect(summary.getByText("Balance to return")).toBeVisible();
  await expect(summary.getByText("₦2,500")).toBeVisible();
  await check(page, "advance-retire", project.name);
  await retire.getByRole("button", { name: "Send to Group Finance" }).click();
  await expect(status(page, "Your receipts are with Group Finance.")).toBeVisible();

  await signInAs(page, "demo-finance");
  await page.goto("/requisitions/advances?tab=review");
  await page.getByRole("link", { name: "RQ-0035" }).filter({ visible: true }).click();
  await expect(section(page, "Cash advance")).toBeVisible();
  await check(page, "advance-review", project.name);
  await page.getByRole("button", { name: "Accept receipts" }).click();
  await expect(page.getByRole("dialog").getByText(/^Collect ₦2,500/)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Accept receipts" }).click();
  await expect(status(page, "The advance is retired.")).toBeVisible();

  // The Supervisor has an overdue advance, so a second one is refused.
  await signInAs(page, "demo-supervisor");
  await page.goto("/requisitions/new");
  await expect(page.getByText(/^Your cash advance RQ-0019 was due on/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Cash advance or imprest" })).toHaveCount(0);
  await check(page, "advance-blocked", project.name);
  await page.goto("/requisitions/new?type=advance");
  await expect(page.getByRole("form", { name: "New requisition" })).toHaveCount(0);
  await page.getByRole("link", { name: "Open cash advance RQ-0019" }).click();
  await expect(section(page, "Cash advance").getByText("9 days overdue.")).toBeVisible();
  await check(page, "advance-overdue", project.name);
});

test("a requisition can be sent with the keyboard alone", async ({ page }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/requisitions/new");
  const tabTo = async (target: Locator) => {
    for (let presses = 0; presses < 40; presses += 1) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    await expect(target).toBeFocused();
  };
  const pick = async (label: string, text: string, option: string) => {
    const box = form.getByRole("combobox", { name: label });
    await expect(box).toBeEditable();
    await tabTo(box);
    await page.keyboard.type(text);
    await expect(page.getByRole("option", { name: option })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(box).toHaveValue(option);
  };
  await tabTo(page.getByRole("link", { name: "Purchase" }));
  await page.keyboard.press("Enter");
  const form = page.getByRole("form", { name: "New requisition" });
  await expect(form).toBeVisible();
  await pick("Budget line", "shop", "Shop supplies");
  await tabTo(form.getByLabel("Needed by", { exact: true }));
  await page.keyboard.type(soon(10));
  await tabTo(form.getByLabel("Purpose"));
  await page.keyboard.type("Labels for the new shelves.");
  await pick("Item", "shelf", "Shelf labels");
  await tabTo(form.getByLabel("Quantity"));
  await page.keyboard.type("5");
  await tabTo(form.getByRole("button", { name: "Submit requisition" }));
  await page.keyboard.press("Enter");
  await expect(status(page, "Sent to Gbenga Garbaniyo, Unit Manager.")).toBeVisible();
});

test("over the limit is shown at once and blocks sending", async ({ page }, { project }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/requisitions/new?type=service");
  const form = page.getByRole("form", { name: "New requisition" });
  await form.getByRole("button", { name: "Submit requisition" }).click();
  await expect(form.getByRole("alert").first()).toContainText("There are 7 problems with this form.");
  await check(page, "requisition-errors", project.name);
  await choose(form, "Budget line", "Repairs");
  await form.getByLabel("Needed by", { exact: true }).fill(soon(3));
  await form.getByLabel("Purpose").fill("New freezer motor.");
  await form.getByLabel("Work needed").fill("Replace the motor");
  await form.getByLabel("Quantity").fill("1");
  await form.getByLabel("Measure").fill("visit");
  await form.getByLabel("Estimated unit cost").fill("475000");
  await expect(form.getByText(/^This is ₦5,000 over the limit for Repairs/).first()).toBeVisible();
  await form.getByRole("button", { name: "Submit requisition" }).click();
  await expect(page).toHaveURL(/type=service/);
  if (project.name === "phone") await page.getByRole("button", { name: "Show details" }).click();
  await expect(page.getByRole("region", { name: "Your requisition" }).getByText("Over the limit by")).toBeVisible();
  await check(page, "requisition-over-limit", project.name);
  await page.reload();
  await expect(page.getByText("Your unfinished requisition is back.")).toBeVisible();
  await expect(page.getByLabel("Work needed")).toHaveValue("Replace the motor");
  await page.goto("/requisitions");
  await expect(page.getByRole("link", { name: "Unfinished requisition: services or repairs" })).toBeVisible();
});

test("Finance changes and adds spending limits", async ({ page }, { project }) => {
  await signInAs(page, "demo-finance");
  await page.goto("/requisitions/limits?unit=supermarket");
  await expect(page.getByRole("link", { name: "Repairs" }).filter({ visible: true })).toBeVisible();
  await check(page, "limits", project.name);
  await page.getByRole("link", { name: "Repairs" }).filter({ visible: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("New limit").fill("100000");
  await dialog.getByLabel("Reason").fill("More repairs this quarter.");
  await dialog.getByRole("button", { name: "Save limit" }).click();
  await expect(dialog.getByText(/^₦180,000 is already used/)).toBeVisible();
  await dialog.getByLabel("New limit").fill("900000");
  await check(page, "limit-change", project.name);
  await dialog.getByRole("button", { name: "Save limit" }).click();
  await expect(status(page, "The limit for Supermarket: Repairs is now ₦900,000, with ₦720,000 left.")).toBeVisible();
  await page.getByRole("button", { name: "Add a limit" }).click();
  await choose(dialog, "Budget line", "New budget line");
  await dialog.getByLabel("Name of the budget line").fill("Training");
  await dialog.getByLabel("Limit", { exact: true }).fill("250000");
  await dialog.getByLabel("Reason").fill("Customer care course.");
  await check(page, "limit-add", project.name);
  await dialog.getByRole("button", { name: "Add limit" }).click();
  await expect(status(page, "Supermarket can now spend ₦250,000 on Training.")).toBeVisible();
  // Everyone else who may look can only look.
  await signInAs(page, "demo-md");
  await page.goto("/requisitions/limits?unit=supermarket");
  await expect(page.getByRole("button", { name: "Add a limit" })).toHaveCount(0);
  await page.getByRole("link", { name: "Repairs" }).filter({ visible: true }).click();
  await expect(dialog.getByText("More repairs this quarter.")).toBeVisible();
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
});

test("lists and reports", async ({ page }, { project }) => {
  test.setTimeout(120_000);
  await signInAs(page, "demo-finance");
  await page.goto("/");
  await expect(section(page, "Cash advances").getByRole("link", { name: /Receipts to check/ })).toContainText("1");
  await check(page, "home-finance", project.name);
  await page.goto("/requisitions?tab=all");
  await expect(page.getByRole("link", { name: "RQ-0033" }).filter({ visible: true })).toBeVisible();
  await check(page, "requisitions-all", project.name);
  await choose(main(page), "Status", "Partly fulfilled");
  await expect(page.getByRole("link", { name: "RQ-0024" }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "RQ-0033" }).filter({ visible: true })).toHaveCount(0);
  await page.goto("/requisitions?tab=reports");
  await check(page, "report-open", project.name);
  for (const [report, name] of [["Approval time by unit", "time"], ["Spend by unit and item", "spend"], ["Unretired advances", "advances"]] as const) {
    await choose(main(page), "Report", report);
    await expect(main(page).getByRole("button", { name: /Export|CSV/ })).toBeVisible();
    await check(page, `report-${name}`, project.name);
  }
  await signInAs(page, "demo-unit-manager");
  await page.goto("/requisitions?tab=unit");
  await expect(page.getByRole("link", { name: "RQ-0030" }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "RQ-0033" }).filter({ visible: true })).toHaveCount(0);
  await check(page, "requisitions-unit", project.name);
});

test("typed addresses are refused without permission", async ({ page }, { project }) => {
  test.skip(project.name !== "desktop");
  const refused = async (as: string, paths: string[]) => {
    await signInAs(page, as);
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByText("You do not have permission to open this page")).toBeVisible();
    }
  };
  await refused("demo-staff", ["/requisitions/limits"]);
  await refused("demo-dean", ["/requisitions", "/requisitions/new", "/requisitions/advances", "/requisitions/limits"]);
  await refused("demo-admin", ["/requisitions", "/requisitions/new"]);
});

test.describe("states", () => {
  test.use({ allowConsoleErrors: true });
  test("records of others, failed loads and empty lists", async ({ page }, { project }) => {
    await signInAs(page, "demo-staff");
    for (const path of ["/requisitions/RQ-0033", "/requisitions/RQ-0099", "/requisitions/RQ-0028/retire"]) {
      await page.goto(path);
      await expect(page.getByText("You do not have permission to open this page")).toBeVisible();
    }
    await page.goto("/requisitions/advances");
    await expect(page.getByText("You have no cash advances.")).toBeVisible();
    await check(page, "advances-empty", project.name);
    await signInAs(page, "demo-finance");
    for (const path of ["/requisitions", "/requisitions/advances", "/requisitions/limits", "/requisitions?tab=reports"]) {
      await page.goto(`${path}${path.includes("?") ? "&" : "?"}__fail=500`);
      await expect(page.getByRole("button", { name: "Try again" }).first()).toBeVisible();
    }
  });
});
