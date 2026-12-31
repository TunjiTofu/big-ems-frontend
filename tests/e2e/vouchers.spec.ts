import { type Locator, type Page, expect } from "@playwright/test";
import { addDays, todayInLagos } from "../../lib/dates";
import { formatDate } from "../../lib/format";
import { check, choose, section, signInAs, test } from "./helpers";

const main = (page: Page) => page.getByRole("main");
const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const soon = (days: number) => formatDate(addDays(todayInLagos(), days));
const button = (within: Page | Locator, name: string | RegExp) => within.getByRole("button", { name, exact: true });
const refused = (page: Page) => page.getByText("You do not have permission to open this page.");
const HOUSE = "demo-guest-house-manager";

async function decide(page: Page, as: string, id: string, action = "Approve", comment?: string) {
  await signInAs(page, as);
  await page.goto(`/approvals?item=${id}`);
  await button(page, action).click();
  const dialog = page.getByRole("dialog");
  if (comment) await dialog.getByRole("textbox").fill(comment);
  await dialog.getByRole("button", { name: new RegExp(`^${action}`) }).click();
  await expect(dialog).toBeHidden();
}

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/v1/dev/reset")).status()).toBe(204);
});

test("journey 5: a voucher is signed by all four signatories, checked in, charged, checked out and settled", async ({ page }, { project }) => {
  test.setTimeout(240_000);
  await signInAs(page, "demo-requester");
  await page.goto("/vouchers");
  await expect(main(page).getByRole("link", { name: "GV-0052" })).toBeVisible();
  await check(page, "vouchers", project.name);
  await main(page).getByRole("link", { name: "New voucher" }).click();

  const form = page.getByRole("form", { name: "New guest voucher" });
  await expect(form.getByText("Sample department A", { exact: true })).toBeVisible();
  await form.getByLabel("Guest name").fill("Professor Test Guest");
  await form.getByLabel("Check-in", { exact: true }).fill(soon(0));
  await form.getByLabel("Check-out", { exact: true }).fill(soon(3));
  await expect(form.getByText("3 nights", { exact: true })).toBeVisible();
  await check(page, "voucher-step-1", project.name);
  await button(form, "Continue").click();

  await expect(form.getByRole("heading", { name: "Services", exact: true })).toBeFocused();
  await expect(form.getByText("Lunch: No price set")).toBeVisible();
  await button(form, "Add a room type").click();
  await choose(form, "Room type", "Senior deluxe, ₦39,000");
  await form.getByLabel("Rooms", { exact: true }).fill("2");
  await button(form, "Add a hall").click();
  await choose(form, "Hall", "Conference room 1, ₦36,000");
  await button(form, "Add a service").click();
  await choose(form, "Service", "Laundry");
  await form.getByLabel("Estimate").fill("10000");
  await button(form, "Add a service").click();
  await choose(form, "Service", "Transport", 1);
  await form.getByLabel("Estimate").nth(1).fill("25000");
  const summary = page.getByRole("region", { name: "Your voucher", exact: true });
  await expect(summary.getByText("₦305,000", { exact: true })).toBeVisible();
  if (project.name === "phone") await button(summary, "Show details").click();
  await expect(summary.getByText("The guest house confirms the rooms before anyone signs.")).toBeVisible();
  await check(page, "voucher-step-2", project.name);
  if (project.name === "phone") await button(summary, "Hide details").click();
  await expect(form.getByText(/^Draft saved/)).toBeVisible();
  await button(form, "Continue").click();

  await expect(form.getByRole("radio", { checked: true })).toHaveCount(0);
  await button(form, "Send voucher").click();
  await expect(form.getByRole("alert").first()).toContainText("Choose who pays.");
  await form.getByRole("radio", { name: /Sample department A/ }).check();
  await check(page, "voucher-step-3", project.name);
  await button(form, "Send voucher").click();
  await expect(page).toHaveURL(/\/vouchers\/GV-0054/);
  await expect(status(page, /^Sent to .*, Guest house\.$/)).toBeVisible();

  await signInAs(page, HOUSE);
  await page.goto("/approvals?item=GV-0054");
  await expect(button(page, "Decline")).toHaveCount(0);
  await check(page, "voucher-room-check", project.name);
  await button(page, "Confirm rooms").click();
  await button(page.getByRole("dialog"), "Confirm rooms").click();
  await expect(page.getByText(/^Rooms confirmed for guest voucher GV-0054\. It is now with /)).toBeVisible();

  for (const as of ["demo-hod", "demo-dean", "demo-director"]) await decide(page, as, "GV-0054");
  await signInAs(page, "demo-president");
  await page.goto("/approvals?item=GV-0054");
  await check(page, "voucher-signatory", project.name);
  await decide(page, "demo-president", "GV-0054");

  await signInAs(page, "demo-requester");
  await page.goto("/vouchers/GV-0054");
  await expect(main(page).getByText("Approved", { exact: true }).first()).toBeVisible();
  await check(page, "voucher-approved", project.name);
  await page.goto("/vouchers/GV-0054/print");
  await expect(main(page).getByText("Babcock Guest House")).toBeVisible();
  for (const role of ["Guest house", "Head of Department", "Dean"]) await expect(main(page).getByText(role, { exact: true })).toBeVisible();
  await check(page, "voucher-print", project.name);

  await signInAs(page, HOUSE);
  await page.goto("/vouchers/front-desk");
  await check(page, "front-desk", project.name);
  await page.getByLabel("Voucher number").fill("54");
  await button(page, "Find").click();
  await button(page, "Check in").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Arrived on", { exact: true }).fill(soon(1));
  await button(dialog, "Check in").click();
  await expect(dialog.getByText(/This date is in the future/).first()).toBeVisible();
  await dialog.getByLabel("Arrived on", { exact: true }).fill(soon(0));
  await dialog.getByLabel("Room numbers").fill("11 and 12");
  await check(page, "front-desk-check-in", project.name);
  await button(dialog, "Check in").click();
  await expect(status(page, "Professor Test Guest is checked in.")).toBeVisible();
  const card = page.getByRole("region", { name: "Voucher", exact: true });
  await expect(card.getByText("₦71,000", { exact: true })).toBeVisible();

  await button(page, "Add a charge").click();
  await choose(dialog, "What was used", "Conference room 1, per day");
  await expect(dialog.getByLabel("Days")).toHaveValue("1");
  await button(dialog, "Add charge").click();
  await expect(status(page, "Conference room 1 is charged. ₦35,000 is left.")).toBeVisible();
  await expect(card.getByText("₦35,000", { exact: true })).toBeVisible();
  await check(page, "front-desk-voucher", project.name);

  await button(page, "Check out").click();
  await expect(dialog.getByText("₦114,000", { exact: true })).toBeVisible();
  await check(page, "front-desk-check-out", project.name);
  await button(dialog, "Check out").click();
  await expect(status(page, "Checked out. The bill of ₦114,000 is with Group Finance.")).toBeVisible();

  await signInAs(page, "demo-finance");
  await page.goto("/vouchers/settlement");
  await expect(section(page, "Owed by payer").getByText("₦282,000")).toBeVisible();
  await check(page, "settlement", project.name);
  await main(page).getByRole("link", { name: "GV-0054" }).click();
  await check(page, "voucher-to-settle", project.name);
  await button(page, "Record payment").click();
  await dialog.getByLabel("Amount paid").fill("100000");
  await dialog.getByLabel("Date paid", { exact: true }).fill(soon(0));
  await dialog.getByLabel("Payment reference").fill("TEST-TRF-001");
  await button(dialog, "Record payment").click();
  await expect(dialog.getByText("Enter the full bill, ₦114,000.").first()).toBeVisible();
  await dialog.getByLabel("Amount paid").fill("114000");
  await check(page, "voucher-settle", project.name);
  await button(dialog, "Record payment").click();
  await expect(status(page, "Guest voucher GV-0054 is settled.")).toBeVisible();
  await expect(section(page, "Payment").getByText("TEST-TRF-001")).toBeVisible();
  await expect(button(page, "Record payment")).toHaveCount(0);
  await check(page, "voucher-settled", project.name);
});

test("₦6,000 with ₦5,000 left is refused, with a top-up or the guest paying", async ({ page }, { project }) => {
  await signInAs(page, HOUSE);
  await page.goto("/vouchers/front-desk?voucher=GV-0040");
  const card = page.getByRole("region", { name: "Voucher", exact: true });
  const dialog = page.getByRole("dialog");
  const charge = async () => {
    await button(page, "Add a charge").click();
    await choose(dialog, "What was used", "Transport");
    await dialog.getByLabel("Amount").fill("6000");
    await button(dialog, "Add charge").click();
    await expect(dialog.getByRole("heading", { name: "Not enough left on this voucher" })).toBeVisible();
  };
  await charge();
  await expect(dialog.getByText("₦5,000 is left, so it is ₦1,000 short.", { exact: false })).toBeVisible();
  await check(page, "front-desk-refused", project.name);
  await button(dialog, "The guest pays").click();
  await expect(status(page, "Transport is marked as paid by the guest. ₦5,000 is still left.")).toBeVisible();
  await expect(card.getByText("₦5,000", { exact: true })).toBeVisible();

  await charge();
  await button(dialog, "Ask for a top-up").click();
  await expect(dialog.getByLabel("Extra amount")).toHaveValue("1,000");
  await dialog.getByLabel("Why is more needed?").fill("Transport to the airport.");
  await button(dialog, "Ask for a top-up").click();
  await expect(status(page, /^The top-up of ₦1,000 is with /)).toBeVisible();
  await expect(section(page, "Top-ups").getByText("Waiting for signatures")).toBeVisible();

  await signInAs(page, "demo-hod");
  await page.goto("/approvals?item=GV-0040");
  await expect(main(page).getByText("Transport to the airport.").first()).toBeVisible();
  await check(page, "voucher-top-up", project.name);
  await button(page, "Approve").click();
  await button(dialog, "Approve ₦1,000 more").click();
  await expect(dialog).toBeHidden();
  for (const as of ["demo-dean", "demo-director", "demo-president"]) await decide(page, as, "GV-0040");
  await signInAs(page, HOUSE);
  await page.goto("/vouchers/front-desk?voucher=GV-0040");
  await expect(card.getByText("₦6,000", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Remove Laundry, ₦5,000" }).click();
  await dialog.getByLabel("Reason").fill("Typed twice.");
  await button(dialog, "Remove charge").click();
  await expect(card.getByText("₦11,000", { exact: true })).toBeVisible();
});

test("a printed code opens its voucher at the front desk, and tells the public only if it is valid", async ({ page, browser }, { project }) => {
  await signInAs(page, "demo-requester");
  await page.goto("/vouchers/GV-0042/print");
  const code = await page.getByRole("img", { name: "QR code to check GV-0042" }).evaluate((svg) => svg.outerHTML);
  // A camera that sees the printed code.
  await page.addInitScript((svg) => {
    // The blank page between two people has no camera.
    if (!navigator.mediaDevices) return;
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 480;
      const context = canvas.getContext("2d")!;
      const image = new Image();
      image.src = `data:image/svg+xml;utf8,${encodeURIComponent(svg.includes("xmlns") ? svg : svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"'))}`;
      setInterval(() => {
        context.fillStyle = "white";
        context.fillRect(0, 0, 480, 480);
        context.drawImage(image, 90, 90, 300, 300);
      }, 60);
      return canvas.captureStream(20);
    };
  }, code);
  await signInAs(page, HOUSE);
  await page.goto("/vouchers/front-desk");
  await button(page, "Scan voucher").click();
  await expect(page).toHaveURL(/voucher=GV-0042/);
  await expect(button(page, "Check in")).toBeVisible();

  const { data } = await (await page.request.get("/api/v1/approvals/GV-0042")).json();
  const visitor = await browser.newContext({ viewport: page.viewportSize() });
  const stranger = await visitor.newPage();
  await stranger.goto(`/verify/${data.info.verifyToken}`);
  await expect(stranger.getByText("Valid", { exact: true })).toBeVisible();
  await expect(stranger.getByText("GV-0042", { exact: true })).toBeVisible();
  await expect(stranger.getByText(data.info.guests[0])).toHaveCount(0);
  await expect(stranger.getByText("₦")).toHaveCount(0);
  await check(stranger, "verify", project.name);
  await visitor.close();
});

test("changing the payer of an approved voucher asks for new signatures first", async ({ page }, { project }) => {
  await signInAs(page, "demo-requester");
  await page.goto("/vouchers/GV-0048");
  await button(page, "More actions").click();
  await page.getByRole("menuitem", { name: "Change voucher" }).click();
  const form = page.getByRole("form", { name: "Change guest voucher" });
  await button(form, "Continue").click();
  await expect(form.getByRole("heading", { name: "Services", exact: true })).toBeFocused();
  await button(form, "Continue").click();
  await expect(button(form, "Save change")).toBeVisible();
  await form.getByRole("radio", { checked: false }).first().check();
  await expect(form.getByText("This needs a new approval, because the payer changes.")).toBeVisible();
  await check(page, "voucher-change", project.name);
  await button(form, "Send for new approval").click();
  await expect(status(page, /^Sent to .*, Head of Department\.$/)).toBeVisible();
  await button(page, "More actions").click();
  await page.getByRole("menuitem", { name: "Cancel voucher" }).click();
  await button(page.getByRole("alertdialog"), "Cancel voucher").click();
  await expect(status(page, "The voucher is cancelled.")).toBeVisible();
});

test("the guest house changes prices, and others read them", async ({ page }, { project }) => {
  await signInAs(page, HOUSE);
  await page.goto("/vouchers/prices");
  await check(page, "voucher-prices", project.name);
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: /^Lunch/ }).click();
  await button(dialog, "Set a price").click();
  await dialog.getByLabel("New price per person").pressSequentially("2x");
  await expect(dialog.getByText("Only numbers can be typed here.")).toBeVisible();
  await dialog.getByLabel("New price per person").fill("2500");
  await dialog.getByLabel("Starts on", { exact: true }).fill(soon(-1));
  await button(dialog, "Save price").click();
  await expect(dialog.getByText(/^This date is in the past\. Choose today or later/).first()).toBeVisible();
  await dialog.getByLabel("Starts on", { exact: true }).fill(soon(0));
  await expect(dialog.getByText("Vouchers already submitted keep their old price.", { exact: false })).toBeVisible();
  await check(page, "voucher-price-change", project.name);
  await button(dialog, "Save price").click();
  await expect(status(page, `Lunch costs ₦2,500 from ${soon(0)}.`)).toBeVisible();

  await button(page, "Add an item").click();
  await choose(dialog, "Category", "Other services");
  await dialog.getByLabel("Name").fill("Ironing");
  await choose(dialog, "Charged", "Per item");
  await dialog.getByLabel("Price per item").fill("300");
  await button(dialog, "Add item").click();
  await expect(status(page, "Ironing is added.")).toBeVisible();
  await page.getByRole("button", { name: /^Ironing/ }).click();
  await button(dialog, "Switch off").click();
  await button(page.getByRole("alertdialog"), "Switch off").click();
  await expect(page.getByRole("button", { name: /^Ironing.*Switched off/ })).toBeVisible();

  await signInAs(page, "demo-finance");
  await page.goto("/vouchers/prices");
  await expect(button(page, "Add an item")).toHaveCount(0);
  await page.getByRole("button", { name: /^Lunch/ }).click();
  await expect(dialog.getByText(`₦2,500 from ${soon(0)}`)).toBeVisible();
  await expect(button(dialog, "Change price")).toHaveCount(0);
});

test("lists filter, and every report opens", async ({ page }, { project }) => {
  test.setTimeout(120_000);
  await signInAs(page, "demo-finance");
  await page.goto("/vouchers?group=checked_in");
  await expect(main(page).getByRole("link", { name: /^GV-/ }).filter({ visible: true })).toHaveCount(2);
  await choose(main(page), "Payer", "University central account");
  await expect(main(page).getByRole("link", { name: /^GV-/ }).filter({ visible: true })).toHaveCount(1);
  await page.goto("/vouchers?tab=reports");
  for (const report of ["Spend by department", "Spend by guest", "Spend by month", "Approved and used", "Waiting by signatory", "Owed by payer", "Price changes", "Cancelled and expired"]) {
    if (report !== "Spend by department") await choose(main(page), "Report", report);
    await expect(main(page).getByRole("region", { name: report }).or(main(page).getByRole("list", { name: report })).filter({ visible: true }).first()).toBeVisible();
    await check(page, `voucher-report-${report.toLowerCase().replaceAll(" ", "-")}`, project.name);
  }
});

test("a voucher can be sent with the keyboard alone", async ({ page }) => {
  await signInAs(page, "demo-requester");
  await page.goto("/vouchers/new");
  const form = page.getByRole("form", { name: "New guest voucher" });
  await expect(form).toBeVisible();
  const tabTo = async (target: Locator) => {
    for (let presses = 0; presses < 60; presses += 1) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    await expect(target).toBeFocused();
  };
  const press = async (name: string) => {
    await tabTo(button(form, name));
    await page.keyboard.press("Enter");
  };
  await tabTo(form.getByLabel("Guest name"));
  await page.keyboard.type("Doctor Keyboard Guest");
  await tabTo(form.getByLabel("Check-in", { exact: true }));
  await page.keyboard.type(soon(2));
  await tabTo(form.getByLabel("Check-out", { exact: true }));
  await page.keyboard.type(soon(3));
  await press("Continue");
  await expect(form.getByRole("heading", { name: "Services", exact: true })).toBeFocused();
  await press("Add a room type");
  const room = form.getByRole("combobox", { name: "Room type" });
  await expect(room).toBeFocused();
  await page.keyboard.type("single");
  await expect(page.getByRole("option", { name: /^Single room/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(room).toHaveValue(/^Single room/);
  await press("Continue");
  await expect(form.getByRole("heading", { name: "Payer and review" })).toBeFocused();
  const payer = form.getByRole("radio").first();
  await tabTo(payer);
  await page.keyboard.press("Space");
  await expect(payer).toBeChecked();
  await press("Send voucher");
  await expect(status(page, /^Sent to .*, Guest house\.$/)).toBeVisible();
});

test.describe("states and refusals", () => {
  test.use({ allowConsoleErrors: true });

  test("typed addresses are refused without the right", async ({ page }) => {
    for (const [person, paths] of [
      ["demo-staff", ["/vouchers", "/vouchers/new", "/vouchers/GV-0052", "/vouchers/GV-0052/edit", "/vouchers/GV-0042/print", "/vouchers/front-desk", "/vouchers/settlement", "/vouchers/prices"]],
      [HOUSE, ["/vouchers/new", "/vouchers/settlement"]],
      ["demo-finance", ["/vouchers/front-desk", "/vouchers/GV-0047/edit"]],
      ["demo-requester", ["/vouchers/prices", "/vouchers/GV-0052/edit"]],
    ] as const) {
      await signInAs(page, person);
      for (const path of paths) {
        await page.goto(path);
        await expect(refused(page), `${person} ${path}`).toBeVisible();
      }
    }
  });

  test("a failed load can be tried again, and nothing typed is lost when sending fails", async ({ page }) => {
    await signInAs(page, HOUSE);
    for (const path of ["/vouchers", "/vouchers/front-desk", "/vouchers/front-desk?voucher=GV-0040", "/vouchers/prices", "/vouchers/GV-0040"]) {
      await page.goto(`${path}${path.includes("?") ? "&" : "?"}__fail=500`);
      await expect(main(page).getByRole("button", { name: "Try again" }).first(), path).toBeVisible();
    }
    await page.goto("/verify/unknown-code");
    await expect(page.getByText("Not valid", { exact: true })).toBeVisible();
    await page.goto("/vouchers/front-desk");
    await button(page, "Find").click();
    await expect(page.getByText("Enter a voucher number.")).toBeVisible();
    await page.getByLabel("Voucher number").fill("9999");
    await button(page, "Find").click();
    await expect(page.getByText("There is no voucher GV-9999. Check the number.")).toBeVisible();
    await button(page, "Scan voucher").click();
    await expect(page.getByText(/^The camera could not be opened/)).toBeVisible();
    await button(page, "Type the number").click();

    await signInAs(page, "demo-requester");
    await page.goto("/vouchers/new");
    const form = page.getByRole("form", { name: "New guest voucher" });
    await button(form, "Continue").click();
    await expect(form.getByRole("alert").first()).toContainText("There are 3 problems with this form.");
    await form.getByLabel("Guest name").fill("Doctor Draft Guest");
    await expect(form.getByText(/^Draft saved/)).toBeVisible();
    await page.reload();
    await expect(form.getByText("Your unfinished voucher is back.")).toBeVisible();
    await expect(form.getByLabel("Guest name")).toHaveValue("Doctor Draft Guest");
  });
});
