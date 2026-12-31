import { type Locator, type Page, expect } from "@playwright/test";
import { check, choose, expectAccessible, section, shot, signInAs, test } from "./helpers";

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/v1/dev/reset")).status()).toBe(204);
});

const DAY = 86_400_000;
/** The Monday so many weeks from now, plus some days, as a person types it: 05/04/2027. */
function typedDay(weeks: number, days = 0) {
  const now = new Date();
  const date = new Date(now.getTime() + ((8 - (now.getUTCDay() || 7)) + weeks * 7 + days) * DAY);
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos" }).format(date);
}
const REFUSED = "You do not have permission to open this page.";
async function chooseDates(page: Page, start: string, end: string) {
  await page.getByRole("textbox", { name: "Start date" }).fill(start);
  await page.getByRole("textbox", { name: "End date" }).fill(end);
  await page.getByRole("textbox", { name: "End date" }).blur();
}

test("journey: staff ask for leave, three people approve it, and the balance drops", async ({ page }, { project }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/leave");
  await expect(section(page, "Balances")).toContainText("13 of 15 days left");
  await expect(section(page, "My requests")).toContainText("LV-0022");
  await check(page, "leave-mine", project.name);

  await page.getByRole("link", { name: "Request leave" }).click();
  const form = page.getByRole("form", { name: "Request leave" });
  await form.getByRole("button", { name: "Submit request" }).click();
  await expect(form.getByRole("alert")).toContainText("Choose a type of leave.");
  await expect(form.getByLabel("Type of leave")).toBeFocused();

  // Four days: one more than is free.
  await choose(form, "Type of leave", "Annual");
  await chooseDates(page, typedDay(15), typedDay(15, 3));
  await expect(form).toContainText("4 calendar days = 4 working days.");
  await expect(form).toContainText("You have 3 days of annual leave left, after 10 days already waiting for approval.");
  await expect(form.getByRole("button", { name: "Ask for unpaid leave instead" })).toBeVisible();
  await check(page, "leave-new-over-balance", project.name);

  await chooseDates(page, typedDay(15), typedDay(15, 1));
  await expect(form).toContainText("Balance after: 1 day.");
  await expect(page.getByRole("region", { name: "Your request" })).toContainText("Unit Manager");
  await expect(form.getByText(/^Draft saved/)).toBeVisible();
  await check(page, "leave-new", project.name);
  await page.reload();
  await expect(page.getByText("Your unfinished request is back.")).toBeVisible();
  await expect(form.getByLabel("Type of leave")).toHaveValue("Annual");
  await form.getByRole("button", { name: "Submit request" }).click();

  await expect(page).toHaveURL(/\/leave\/LV-\d+\?sent=1$/);
  const id = new URL(page.url()).pathname.split("/").at(-1)!;
  await expect(page.getByRole("status").filter({ hasText: /^Sent to .+, Supervisor\.$/ })).toBeFocused();
  await check(page, "leave-detail-sent", project.name);

  for (const person of ["demo-supervisor", "demo-unit-manager", "demo-hr"]) {
    await signInAs(page, person);
    await page.goto(`/approvals?item=${id}`);
    await page.getByRole("button", { name: "Approve" }).click();
    await page.getByRole("dialog").getByRole("button", { name: /^Approve/ }).click();
    await expect(page.getByText(new RegExp(`^Leave request ${id} approved`))).toBeVisible();
  }

  await signInAs(page, "demo-staff");
  await page.goto("/leave");
  await expect(section(page, "Balances")).toContainText("11 of 15 days left");
  await page.goto(`/leave/${id}/letter`);
  await expect(page.getByRole("button", { name: "Print letter" })).toBeVisible();
  await expect(page.getByText(/^Your annual leave is approved for/)).toBeVisible();
  await check(page, "leave-letter", project.name);

  await page.goto(`/leave/${id}`);
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Cancel request" }).click();
  await page.getByRole("dialog").or(page.getByRole("alertdialog")).getByRole("button", { name: "Cancel request" }).click();
  await expect(page.getByText("The request is cancelled. The days are back in your balance.")).toBeVisible();
});

test("leave can be requested with the keyboard alone", async ({ page }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/leave/new");
  const form = page.getByRole("form", { name: "Request leave" });
  const tabTo = async (target: Locator) => {
    for (let presses = 0; presses < 40; presses += 1) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    await expect(target).toBeFocused();
  };
  const type = form.getByRole("combobox", { name: "Type of leave" });
  await expect(type).toBeEditable();
  await tabTo(type);
  await page.keyboard.type("ann");
  await expect(page.getByRole("option", { name: "Annual" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(type).toHaveValue("Annual");
  await tabTo(page.getByRole("textbox", { name: "Start date" }));
  await page.keyboard.type(typedDay(15));
  await tabTo(page.getByRole("textbox", { name: "End date" }));
  await page.keyboard.type(typedDay(15, 1));
  await tabTo(form.getByRole("button", { name: "Submit request" }));
  await expect(form).toContainText("Balance after: 1 day.");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/leave\/LV-\d+\?sent=1$/);
});

test("a returned request is changed and sent again", async ({ page }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/leave/LV-0018");
  await page.getByRole("link", { name: "Change and send again" }).click();
  await expect(page.getByText("Please say who can cover the till.")).toBeVisible();
  await expect(page.getByLabel("Type of leave")).toHaveValue("Casual");
  await page.getByLabel("Reason").fill("A colleague covers the till.");
  await page.getByRole("button", { name: "Send again" }).click();
  await expect(page.getByText(/^Sent to .+, Supervisor\.$/)).toBeVisible();
  await expect(page.getByText("Before it was sent again")).toBeVisible();
});

test("the calendar shows who is away and never why", async ({ page }, { project }) => {
  await signInAs(page, "demo-hr");
  await page.goto("/leave/calendar");
  await expect(page.getByRole("heading", { level: 1, name: "Leave calendar" })).toBeVisible();
  const shown = project.name === "desktop" ? page.getByRole("table") : page.getByRole("list", { name: /^People on leave in/ });
  await expect(shown).toBeVisible();
  await expect(shown).not.toContainText(/annual|casual|sick|study/i);
  await check(page, "leave-calendar", project.name);
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(page).toHaveURL(/month=\d{4}-\d{2}$/);
  await page.getByRole("button", { name: "This month" }).click();
  await expect(page).not.toHaveURL(/month=/);
});

test("people plan their leave and their manager settles a clash", async ({ page }, { project }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/leave/plan");
  const mine = section(page, "My plan");
  await expect(mine).toContainText("Same dates as:");
  await expect(section(page, "Team plans")).toHaveCount(0);

  await signInAs(page, "demo-unit-manager");
  await page.goto("/leave/plan");
  const team = section(page, "Team plans");
  await expect(team).toContainText("Same dates as:");
  await check(page, "leave-plan", project.name);
  await team.getByRole("button", { name: /^Ask for other dates/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Ask for other dates" }).click();
  await expect(dialog.getByLabel("Comment")).toBeFocused();
  await dialog.getByLabel("Comment").fill("Please choose September.");
  await dialog.getByRole("button", { name: "Ask for other dates" }).click();
  await expect(page.getByText(/is asked to choose other dates than/)).toBeVisible();
  await expect(team).toContainText("Please choose September.");
});

test("Group HR follows team leave, late returns and reports", async ({ page }, { project }) => {
  await signInAs(page, "demo-hr");
  await page.goto("/leave/team");
  await expect(page.getByRole("link", { name: "LV-0022" }).first()).toBeVisible();
  await check(page, "leave-team-requests", project.name);
  for (const [address, name] of [["?tab=balances", "leave-team-balances"], ["?tab=reports", "leave-report-taken"], ["?tab=reports&report=upcoming", "leave-report-upcoming"], ["?tab=reports&report=none", "leave-report-none"], ["?tab=reports&report=liability", "leave-report-liability"]]) {
    await page.goto(`/leave/team${address}`);
    await expect(page.getByRole("button", { name: /Export/ }).first()).toBeVisible();
    await check(page, name, project.name);
  }
  await page.goto("/leave/team?tab=late");
  await page.getByRole("link", { name: "LV-0010" }).first().click();
  await expect(page.getByText(/working days? late so far/)).toBeVisible();
  await check(page, "leave-detail-late", project.name);
  await page.getByRole("button", { name: "Confirm return" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm return" }).click();
  await expect(page.getByText(/^The return of .+ is confirmed\.$/)).toBeVisible();
  await page.goto("/leave/team?tab=late");
  await expect(page.getByText("Nobody is late back from leave.")).toBeVisible();
});

test("Group HR sets the leave rules, and others can only read them", async ({ page }, { project }) => {
  await signInAs(page, "demo-hr");
  await page.goto("/leave/settings");
  const limits = page.getByRole("form", { name: "Limits" });
  await limits.getByLabel("Longest leave without a medical certificate").fill("");
  await limits.getByRole("button", { name: /^Save/ }).click();
  await expect(limits.getByRole("alert")).toContainText("Enter the number of days.");
  await limits.getByLabel("Longest leave without a medical certificate").fill("3");
  await limits.getByRole("button", { name: /^Save/ }).click();
  await expect(limits.getByText("Saved.")).toBeVisible();
  await expect(section(page, "Limits").getByText("Sample", { exact: true })).toHaveCount(0);
  await check(page, "leave-settings", project.name);
  // A new row has no errors until the person leaves it empty.
  for (const name of ["Add leave type", "Add grade", "Add department", "Add holiday", "Add unit"]) {
    await page.goto("/leave/settings");
    await page.getByRole("button", { name }).click();
    await page.waitForTimeout(300);
    await expect(page.locator("[aria-invalid=true]"), name).toHaveCount(0);
  }

  await signInAs(page, "demo-auditor");
  await page.goto("/leave/settings");
  await expect(page.getByText("Only Group HR can change them.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Save/ })).toHaveCount(0);
});

test("the directory finds people without putting names in the address", async ({ page }, { project }) => {
  await signInAs(page, "demo-hr");
  await page.goto("/staff");
  const people = project.name === "phone" ? page.getByRole("list", { name: "Staff" }) : section(page, "Staff").getByRole("table");
  await expect(people).toBeVisible();
  await check(page, "staff-directory", project.name);
  if (project.name !== "phone") {
    // Anywhere on the row opens the record.
    await people.getByRole("row").nth(1).getByRole("cell").last().click({ force: true });
    await expect(page).toHaveURL(/\/staff\/[\w-]+$/);
    await page.goBack();
  }
  await page.getByRole("main").getByRole("combobox", { name: "Unit" }).click();
  await expect(page.getByRole("option", { name: "Bookshop" })).toBeVisible();
  // The list has finished appearing before its contrast is measured.
  await page.waitForTimeout(300);
  await expectAccessible(page, "[role=listbox]");
  await shot(page, "staff-directory-dropdown", project.name);
  // An open list hides the page behind it, so leaving it by keyboard has to bring the page back first.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(page.getByRole("combobox", { name: "Type" })).toBeFocused();
  expect(await page.evaluate(() => document.activeElement?.closest("[aria-hidden=true]") === null)).toBe(true);
  await choose(page.getByRole("main"), "Unit", "Bookshop");
  await expect(page).toHaveURL(/unit=bookshop/);
  await page.getByLabel("Search by name or staff number").fill("nobody here");
  await expect(page.getByText(/^Nothing matches these filters: Search: nobody here, Unit: Bookshop\./)).toBeVisible();
  await expect(page).not.toHaveURL(/nobody/);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByLabel("Search by name or staff number")).toHaveValue("");

  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("dialog").getByRole("searchbox").fill("Gbenga");
  await page.getByRole("dialog").getByRole("link", { name: /Gbenga Garbaniyo/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Gbenga Garbaniyo" })).toBeVisible();
  await expect(page).toHaveTitle(/^Staff record/);
});

test("a staff record keeps its history, and hides pay until asked", async ({ page }, { project }) => {
  await signInAs(page, "demo-hr");
  await page.goto("/staff/demo-staff");
  const pay = section(page, "Pay and bank");
  await expect(pay).toContainText(/•••• \d{4}/);
  await check(page, "staff-overview", project.name);
  await pay.getByRole("button", { name: "Show numbers" }).click();
  await expect(pay).toContainText(/\d{10}/);
  for (const tab of ["Employment", "Documents", "Leave", "Appraisals", "History"]) {
    await page.getByRole("navigation", { name: "Staff record" }).getByRole("link", { name: tab }).click();
    await expect(page).toHaveURL(new RegExp(`tab=${tab.toLowerCase()}`));
    await expect(page.getByRole("main")).not.toContainText("Loading");
    await check(page, `staff-${tab.toLowerCase()}`, project.name);
  }

  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Change employment" }).click();
  await choose(page, "What changes?", "Promotion");
  await page.getByRole("button", { name: "Save change" }).click();
  await expect(page.getByRole("alert").first()).toContainText("There are 3 problems with this form.");
  await page.getByLabel("New job title").fill("Senior Attendant");
  await page.getByRole("textbox", { name: "Takes effect on" }).fill(typedDay(2));
  await page.getByLabel("Reason").fill("Strong year.");
  await expect(page.getByText(/^Nothing changes until/)).toBeVisible();
  await check(page, "staff-change", project.name);
  await page.getByRole("button", { name: "Save change" }).click();
  await expect(page.getByText(/^Promoted from .+ to Senior Attendant\. This takes effect on/)).toBeVisible();
  await expect(section(page, "History")).toContainText("Reason: Strong year.");
});

test("Group HR adds somebody, and an unfinished form comes back", async ({ page }, { project }) => {
  await signInAs(page, "demo-hr");
  await page.goto("/staff/new");
  const form = page.getByRole("form", { name: "Add staff member" });
  await form.getByRole("button", { name: "Add staff member" }).click();
  await expect(form.getByRole("alert").first()).toContainText(/There are \d+ problems with this form\./);
  await expect(form.getByLabel("Full name")).toBeFocused();
  await check(page, "staff-new-errors", project.name);

  await form.getByLabel("Full name").fill("Sample Newperson");
  await form.getByLabel("Phone number").first().fill("0800 000 0001");
  await form.getByLabel("Home address").fill("1 Sample Street");
  await expect(form.getByText(/^Draft saved/)).toBeVisible();
  await page.reload();
  await expect(page.getByText("Your unfinished form is back.")).toBeVisible();
  await expect(form.getByLabel("Full name")).toHaveValue("Sample Newperson");

  for (const group of ["Next of kin", "Emergency contact"]) {
    const contact = form.getByRole("group", { name: group });
    await contact.getByLabel("Name").fill("Sample Relative");
    await contact.getByLabel("Relationship").fill("Sibling");
    await contact.getByLabel("Phone number").fill("0800 000 0002");
  }
  await form.getByLabel("Unit or department").fill("Checkout");
  await page.getByRole("option", { name: /Checkout/ }).click();
  await form.getByLabel("Job title").fill("Cashier");
  await choose(form, "Grade", "Sample grade A");
  await choose(form, "Employment type", "Contract");
  await form.getByRole("textbox", { name: "Start date" }).fill(typedDay(1));
  await form.getByLabel("Bank", { exact: true }).fill("Sample Bank");
  await form.getByLabel("Account number").fill("0000000001");
  await form.getByLabel("Name on the account").fill("Sample Newperson");
  await form.locator("input[type=file]").first().setInputFiles({ name: "letter.pdf", mimeType: "application/pdf", buffer: Buffer.from("sample") });
  await expect(form.getByRole("group", { name: "letter.pdf" })).toBeVisible();
  await expect(form.getByText("Choose the kind of document.")).toHaveCount(0);
  await choose(form.getByRole("group", { name: "letter.pdf" }), "Kind of document", "Appointment letter");
  await check(page, "staff-new", project.name);
  await expect(form.getByText("Choose the kind of document.")).toHaveCount(0);
  // Still one way to remove the file after the draft has saved itself, and it works.
  await page.waitForTimeout(3_000);
  await expect(form.getByRole("button", { name: /^Remove/ })).toHaveCount(1);
  await form.getByRole("button", { name: /^Remove/ }).click();
  await expect(form.getByRole("group", { name: "letter.pdf" })).toHaveCount(0);
  await form.getByRole("button", { name: "Add staff member" }).click();
  await expect(page.getByText(/^Sample Newperson is added\. The staff number is BIG-\d{4}\.$/)).toBeVisible();
  await page.goto("/staff/new");
  await expect(page.getByLabel("Full name")).toHaveValue("");
});

test("ending employment states what closes and leaves a checklist", async ({ page }, { project }) => {
  await signInAs(page, "demo-hr");
  await page.goto("/staff/demo-staff/exit");
  await expect(page.getByText(/account closes for every module/)).toBeVisible();
  await page.getByRole("textbox", { name: "Last working day" }).fill(typedDay(3));
  await page.getByLabel("Reason").fill("Resigned.");
  await page.getByRole("checkbox").first().check();
  await check(page, "staff-exit", project.name);
  await page.getByRole("button", { name: "End employment" }).click();
  const dialog = page.getByRole("dialog").or(page.getByRole("alertdialog"));
  await expect(dialog).toContainText("This cannot be undone.");
  await dialog.getByRole("button", { name: "End employment" }).click();
  await expect(page).toHaveURL(/\/staff\/demo-staff\?saved=1$/);
  await expect(section(page, "Exit checklist")).toContainText(/1 of \d+ done/);
  await section(page, "Exit checklist").getByRole("checkbox").nth(1).click();
  await expect(section(page, "Exit checklist")).toContainText(/2 of \d+ done/);
});

test("people see their own record, and managers only the working part of it", async ({ page }, { project }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/profile");
  await expect(section(page, "Pay and bank")).toContainText("••••");
  await expect(section(page, "Documents")).toBeVisible();
  await check(page, "profile-own-record", project.name);

  await signInAs(page, "demo-unit-manager");
  await page.goto("/staff/demo-staff");
  await expect(section(page, "Contact")).toBeVisible();
  await expect(section(page, "Pay and bank")).toContainText("Only Group HR and the person can see pay and bank details.");
  await expect(page.getByRole("button", { name: "More actions" })).toHaveCount(0);
});

test.describe("with failing requests", () => {
  test.use({ allowConsoleErrors: true });
  const refused: [string, string[]][] = [
    ["demo-staff", ["/staff", "/staff/new", "/staff/demo-supervisor", "/staff/demo-staff/change", "/leave/team", "/leave/settings", "/leave/LV-0009", "/leave/LV-0022/edit"]],
    ["demo-unit-manager", ["/staff/new", "/staff/demo-staff/exit", "/leave/settings", "/leave/LV-0024"]],
    ["demo-dean", ["/leave", "/leave/new", "/leave/calendar", "/leave/plan", "/staff"]],
  ];
  for (const [person, paths] of refused) {
    test(`typed addresses are refused like missing menu items: ${person}`, async ({ page }) => {
      await signInAs(page, person);
      for (const path of paths) {
        await page.goto(path);
        await expect(page.getByText(REFUSED), path).toBeVisible();
      }
    });
  }

  test("every screen shows an error with a retry", async ({ page }) => {
    await signInAs(page, "demo-hr");
    for (const path of ["/staff", "/staff/new", "/staff/demo-staff", "/staff/demo-staff/change", "/staff/demo-staff/exit", "/leave", "/leave/new", "/leave/LV-0010", "/leave/calendar", "/leave/plan", "/leave/team", "/leave/team?tab=balances", "/leave/settings"]) {
      await page.goto(`${path}${path.includes("?") ? "&" : "?"}__fail=422`);
      await expect(page.getByRole("button", { name: "Try again" }).first(), path).toBeVisible();
    }
  });
});
test("leaving an empty dropdown says so", async ({ page }) => {
  await signInAs(page, "demo-hr");
  await page.goto("/staff/new");
  const grade = page.getByRole("combobox", { name: "Employment type" });
  await grade.click();
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByText("Choose an employment type.")).toBeVisible();
});
