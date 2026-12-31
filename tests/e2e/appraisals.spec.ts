import { type Locator, type Page, expect } from "@playwright/test";
import { addDays, todayInLagos } from "../../lib/dates";
import { formatDate } from "../../lib/format";
import { check, choose, section, shot, signInAs, test } from "./helpers";

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/v1/dev/reset")).status()).toBe(204);
});

/** The address of the person's appraisal that is under way. */
async function openMine(page: Page) {
  await page.goto("/appraisals");
  await section(page, "In progress").getByRole("link").first().click();
  await expect(page).toHaveURL(/\/appraisals\/AP-\d+$/);
  return new URL(page.url()).pathname;
}
async function open(page: Page, person: string, path: string) {
  await signInAs(page, person);
  await page.goto(path);
  await expect(page.getByRole("list", { name: "Stages" })).toBeAttached();
}
/** The message after an action. The history can hold the same words. */
const said = (page: Page, text: RegExp) => page.getByRole("status").filter({ hasText: text });
/** Picks one rating for every competency on the form. */
async function rateAll(form: Locator, rating: number) {
  const groups = form.locator("fieldset[id$=rating]");
  for (let index = 0; index < (await groups.count()); index += 1) await groups.nth(index).getByRole("radio").nth(rating - 1).check();
}

test("journey: a quarterly appraisal from goals to acknowledgement and second-level review", async ({ page }, { project }) => {
  test.setTimeout(120_000);
  const [person, manager, second] = ["demo-guest-house-manager", "demo-md", "demo-hr"];

  // Goals: the weights have to total 100%.
  await signInAs(page, person);
  const path = await openMine(page);
  const goals = page.getByRole("form", { name: "Goals" });
  const occupancy = goals.getByRole("group", { name: "Occupancy", exact: true });
  await occupancy.getByLabel("Weight").fill("30");
  await expect(goals.getByRole("status").first()).toHaveText("The weights total 90%. Add 10% to reach 100%.");
  await goals.getByRole("button", { name: "Send goals to manager" }).click();
  await expect(goals.getByRole("alert")).toContainText("Add 10%");
  await check(page, "appraisal-goals", project.name);
  await occupancy.getByLabel("Weight").fill("40");
  await expect(goals.getByRole("status").first()).toHaveText("The weights total 100%.");
  await expect(goals.getByRole("alert")).toHaveCount(0);
  await goals.getByRole("button", { name: "Send goals to manager" }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Goals sent to Adaora Adekorinwa/ })).toBeFocused();

  await open(page, manager, path);
  const agree = page.getByRole("form", { name: "Agree the goals" });
  await agree.getByRole("radio", { name: /^Return for changes/ }).check();
  await agree.getByRole("button", { name: "Return goals" }).click();
  await expect(agree.getByText("Write what has to change.").first()).toBeVisible();
  await agree.getByRole("radio", { name: /^Agree/ }).check();
  await check(page, "appraisal-goals-manager", project.name);
  await agree.getByRole("button", { name: "Agree goals" }).click();
  await expect(said(page, /^Goals agreed/)).toBeVisible();

  // Self-review: every level is described, and nothing typed is lost.
  await open(page, person, path);
  let form = page.getByRole("form", { name: "Self-review" });
  await expect(form.getByText("Speaks up when something is wrong.")).toBeVisible();
  await form.getByRole("button", { name: "Send self-review" }).click();
  await expect(form.getByRole("alert")).toContainText("Enter the result for Occupancy.");
  await expect(form.getByRole("alert")).toContainText("Choose a rating for Integrity.");
  await form.getByRole("group", { name: "Occupancy", exact: true }).getByLabel("Actual result").fill("91");
  await expect(form.getByRole("group", { name: "Occupancy", exact: true })).toContainText("130% of target: score 5 of 5.");
  await form.getByRole("group", { name: "Occupancy", exact: true }).getByLabel("Evidence").fill("Monthly occupancy report.");
  await expect(form.getByText(/^Draft saved/)).toBeVisible();
  await page.reload();
  await expect(form.getByRole("group", { name: "Occupancy", exact: true }).getByLabel("Actual result")).toHaveValue("91");
  await form.getByRole("group", { name: "Average room rate", exact: true }).getByLabel("Actual result").fill("40,000");
  await form.getByRole("group", { name: "Guest rating", exact: true }).getByLabel("Actual result").fill("8");
  await rateAll(form, 5);
  await expect(section(page, "Score")).toContainText("4.64 of 5");
  await check(page, "appraisal-self-review", project.name);
  await form.getByRole("button", { name: "Send self-review" }).click();
  await expect(said(page, /^Self-review sent to Adaora Adekorinwa/)).toBeVisible();

  // Manager review: side by side, with large differences marked, and hidden from the person until shared.
  await open(page, manager, path);
  form = page.getByRole("form", { name: "Manager review" });
  await expect(form.getByRole("group", { name: "Occupancy", exact: true }).getByLabel("Actual result")).toHaveValue("91");
  await expect(form.getByText("Evidence: Monthly occupancy report.")).toBeVisible();
  await form.getByRole("group", { name: "Occupancy", exact: true }).getByLabel("Actual result").fill("56");
  await expect(form.getByRole("group", { name: "Occupancy", exact: true })).toContainText("Large difference");
  await rateAll(form, 3);
  await expect(form.getByText("Self-rating").first()).toBeVisible();
  await expect(form.getByText(/^Draft saved/)).toBeVisible();
  await check(page, "appraisal-manager-review", project.name);
  await signInAs(page, person);
  await page.goto(path);
  await expect(page.getByText(/^Manager review is with Adaora Adekorinwa/)).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Large difference");
  await open(page, manager, path);
  await form.getByRole("button", { name: "Share for the meeting" }).click();
  await expect(page.getByText(/can now see your ratings/)).toBeVisible();

  // Meeting: agreed scores, a development plan and a recommendation.
  form = page.getByRole("form", { name: "Meeting" });
  await expect(form.getByRole("group", { name: "Occupancy", exact: true })).toContainText("Large difference");
  await form.getByRole("button", { name: "Send to acknowledge" }).click();
  await expect(form.getByRole("alert")).toContainText("There are 4 problems with this form.");
  // The meeting has been held, so next week is refused as it is typed, and cannot be picked.
  const heldOn = form.getByRole("textbox", { name: "Date of the meeting" });
  await heldOn.fill(addDays(todayInLagos(), 7));
  await expect(form.getByText("This date is in the future. Choose today or earlier.")).toBeVisible();
  await check(page, "appraisal-meeting-future-date", project.name);
  await heldOn.fill("");
  await form.getByRole("button", { name: "Pick a date: Date of the meeting" }).click();
  const calendar = page.getByRole("dialog", { name: "Calendar" });
  await expect(calendar.getByRole("button", { name: "Go to the Next Month" })).toBeDisabled();
  await expect(calendar.getByRole("gridcell").getByRole("button", { disabled: false })).toHaveCount(1);
  await shot(page, "appraisal-meeting-calendar", project.name);
  await calendar.getByRole("gridcell").getByRole("button", { disabled: false }).click();
  await page.keyboard.press("Escape");
  await expect(heldOn).toHaveValue(formatDate(todayInLagos()));
  // Letters never reach a number field, and it says so.
  const agreed = form.getByRole("group", { name: "Occupancy", exact: true }).getByLabel("Agreed result");
  await agreed.press("End");
  await agreed.pressSequentially("x");
  await expect(agreed).toHaveValue("56");
  await expect(form.getByText("Only numbers can be typed here.")).toBeVisible();
  await shot(page, "appraisal-meeting-letter", project.name);
  await form.getByLabel("Strengths").fill("Guests come back.");
  await form.getByLabel("Gaps").fill("Weekday bookings are low.");
  await form.getByLabel("Development plan").fill("Visit two other guest houses by March.");
  await form.getByRole("checkbox", { name: "Training" }).check();
  await form.getByLabel("Training needed").fill("Hotel marketing");
  await check(page, "appraisal-meeting", project.name);
  await form.getByRole("button", { name: "Send to acknowledge" }).click();
  await expect(said(page, /^Agreed scores sent to/)).toBeVisible();

  // Acknowledging is not agreeing, and the recommendation waits for the outcome.
  await open(page, person, path);
  await expect(section(page, "Agreed score")).toContainText("3.36");
  const answer = page.getByRole("form", { name: "Your answer" });
  await expect(answer).toContainText("This does not say that I agree with them.");
  await expect(page.getByRole("main")).not.toContainText("Hotel marketing");
  await answer.getByRole("radio", { name: /^Acknowledge/ }).check();
  await check(page, "appraisal-acknowledge", project.name);
  await answer.getByRole("button", { name: "Acknowledge" }).click();
  await expect(page.getByText(/^You have acknowledged your scores\. It is now with Babajide Bamidorofe\.$/)).toBeVisible();

  await open(page, second, path);
  const fair = page.getByRole("form", { name: "Second-level review" });
  await fair.getByRole("radio", { name: /^Confirm/ }).check();
  await check(page, "appraisal-second-level", project.name);
  await fair.getByRole("button", { name: "Confirm scores" }).click();
  await expect(said(page, /^Scores confirmed/)).toBeVisible();

  await open(page, person, path);
  await expect(section(page, "Outcome")).toContainText("3.36 of 5");
  await expect(section(page, "Outcome")).toContainText("Sample band 3");
  await expect(section(page, "Outcome")).toContainText("Training: Hotel marketing");
  await expect(page.getByText("Recommendation", { exact: true })).toHaveCount(1);
  await check(page, "appraisal-outcome", project.name);
});

test("a self-review can be done with the keyboard alone", async ({ page }) => {
  await signInAs(page, "demo-staff");
  await openMine(page);
  const form = page.getByRole("form", { name: "Self-review" });
  const results = form.getByLabel("Actual result");
  for (let index = 0; index < 3; index += 1) {
    await results.nth(index).focus();
    await page.keyboard.type("90");
  }
  const groups = form.locator("fieldset[id$=rating]");
  for (let index = 0; index < (await groups.count()); index += 1) {
    await groups.nth(index).getByRole("radio").first().focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(groups.nth(index).getByRole("radio").nth(2)).toBeChecked();
  }
  await form.getByRole("button", { name: "Send self-review" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: /^Self-review sent to Halima Ibekwusi/ })).toBeFocused();
});

test("staff see their appraisals and past scores", async ({ page }, { project }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/appraisals");
  await expect(section(page, "In progress")).toContainText("Your turn");
  await expect(section(page, "Past scores").getByRole("link")).toHaveCount(3);
  await check(page, "appraisals-mine", project.name);
  await section(page, "Past scores").getByRole("link").first().click();
  await expect(page.getByText(/^This cycle is closed/)).toBeVisible();
  await expect(section(page, "Outcome")).toContainText("How this score was made");
  await expect(page.getByRole("button", { name: "Appeal" })).toHaveCount(0);
  await expect(page).toHaveTitle(/^Appraisal/);
});

test("an outcome is appealed and decided", async ({ page }, { project }) => {
  await signInAs(page, "demo-supervisor");
  await page.goto("/appraisals");
  await section(page, "Past scores").getByRole("link").first().click();
  await page.getByRole("button", { name: "Appeal" }).click();
  const path = new URL(page.url()).pathname;
  await page.getByRole("button", { name: "Send appeal" }).click();
  await expect(page.getByText("Write why you appeal.").first()).toBeVisible();
  await page.getByLabel("Why do you appeal?").fill("Sales for May were left out.");
  await page.getByRole("button", { name: "Send appeal" }).click();
  await expect(page.getByText(/^Your appeal is sent\. It is now with Babajide Bamidorofe\.$/)).toBeVisible();

  await open(page, "demo-hr", path);
  const decide = page.getByRole("form", { name: "Decide the appeal" });
  await decide.getByRole("radio", { name: /^Review the scores again/ }).check();
  await decide.getByLabel("Comment").fill("Add the sales for May.");
  await check(page, "appraisal-appeal", project.name);
  await decide.getByRole("button", { name: "Send back for review" }).click();
  await expect(said(page, /^The appraisal is back with/)).toBeVisible();
});

test("a manager follows the team, and never sees a ranking", async ({ page }, { project }) => {
  await signInAs(page, "demo-unit-manager");
  await page.goto("/appraisals/team");
  const list = project.name === "phone" ? page.getByRole("list", { name: "Team appraisals" }) : section(page, "Team appraisals").getByRole("table");
  await expect(list).toContainText("Your turn");
  await expect(list).toContainText(/days? (left|late)/);
  await expect(list).not.toContainText(/score|band/i);
  await check(page, "appraisals-team", project.name);
  await choose(page, "Waiting on", "Me");
  await expect(page).toHaveURL(/turn=1/);
  await expect(list).not.toContainText("In progress");
  await choose(page, "Stage", "Outcome");
  await expect(page.getByText(/^Nothing matches these filters: Stage: Outcome, Waiting on me/)).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(list).toContainText("In progress");

  await page.getByRole("navigation", { name: "Team appraisals" }).getByRole("link", { name: "Reports" }).click();
  await expect(section(page, "Completion by unit").or(page.getByRole("list", { name: "Completion by unit" })).first()).toContainText("Supermarket");
  for (const [name, file] of [["Ratings by unit", "spread"], ["KPI achievement by unit", "kpis"], ["Training needs", "training"]]) {
    await choose(page, "Report", name);
    await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
    await check(page, `appraisals-report-${file}`, project.name);
  }
});

test("a supervisor sees only their own people, and no reports", async ({ page }) => {
  await signInAs(page, "demo-supervisor");
  await page.goto("/appraisals/team");
  await expect(page.getByRole("link", { name: /Ifeoma Jolaoluwemi/ }).first()).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Team appraisals" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Unit" })).toHaveCount(0);
});

test("Group HR calibrates with a reason, and gives everyone their outcome", async ({ page }, { project }) => {
  await signInAs(page, "demo-hr");
  await page.goto("/appraisals/cycles");
  await expect(page.getByRole("link", { name: /^Annual review/ }).first()).toBeVisible();
  await check(page, "appraisal-cycles", project.name);
  await page.getByRole("link", { name: /^Annual review/ }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Annual review/ })).toBeAttached();
  await check(page, "appraisal-completion", project.name);
  await page.getByRole("link", { name: "Calibration" }).click();
  await expect(page.getByRole("heading", { name: "Ratings by unit" })).toBeVisible();
  await check(page, "appraisal-calibration", project.name);

  await choose(page.getByRole("main"), "Unit", "Supermarket");
  await page.getByRole("button", { name: "Change the score of Ifeoma Jolaoluwemi" }).filter({ visible: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("New score").fill("3.5");
  await dialog.getByRole("button", { name: "Change score" }).click();
  await expect(dialog.getByText("Write why the score changes.").first()).toBeVisible();
  await dialog.getByLabel("Reason").fill("The Supermarket rates higher than other units.");
  await dialog.getByRole("button", { name: "Change score" }).click();
  await expect(page.getByText("The score of Ifeoma Jolaoluwemi is now 3.5.")).toBeVisible();
  await page.getByRole("button", { name: "Finish calibration" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Finish calibration" }).click();
  await expect(said(page, /^Calibration is finished\./)).toBeVisible();

  await signInAs(page, "demo-staff");
  await page.goto("/appraisals");
  await section(page, "Past scores").getByRole("link", { name: /^Annual review/ }).click();
  await expect(section(page, "Outcome")).toContainText("3.5 of 5");
  await expect(section(page, "Outcome")).toContainText("The Supermarket rates higher than other units.");
  await expect(section(page, "Outcome")).toContainText("Average of the quarters");
  await check(page, "appraisal-annual-outcome", project.name);
});

test.describe(() => {
// The browser logs the refused request.
test.use({ allowConsoleErrors: true });
test("Group HR opens a cycle, and cannot close one with an open appeal", async ({ page }, { project }) => {
  await signInAs(page, "demo-hr");
  await page.goto("/appraisals/cycles");
  await page.getByRole("button", { name: "Open a cycle" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Open cycle" }).click();
  await expect(dialog.getByText("Choose a quarter.").first()).toBeVisible();
  const year = new Date().getFullYear() + 1;
  await choose(dialog, "Quarter", "Quarter 2");
  await choose(dialog, "Year", String(year));
  await check(page, "appraisal-open-cycle", project.name);
  await dialog.getByRole("button", { name: "Open cycle" }).click();
  await expect(page.getByText(new RegExp(`^Quarter 2, ${year} is open for \\d+ people`))).toBeVisible();
  await expect(page.getByText(/^Left out: Adaora Adekorinwa/)).toBeVisible();

  await page.getByRole("link", { name: /^Quarter 4|^Quarter \d/ }).filter({ visible: true }).nth(1).click();
  await expect(page.getByText(/appeals? (is|are) still open/)).toBeVisible();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Close cycle" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Close cycle" }).click();
  await expect(page.getByRole("alertdialog").getByRole("alert")).toContainText("still open");
});
});

test("Group HR edits the KPI library, and others can only read it", async ({ page }, { project }) => {
  await signInAs(page, "demo-hr");
  await page.goto("/appraisals/library");
  await check(page, "appraisal-library", project.name);
  await page.getByRole("link", { name: "Add KPI" }).click();
  await page.getByLabel("Name").fill("Till differences");
  await page.getByLabel("Counted in").fill("naira");
  await choose(page, "Which result is better?", "Lower");
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Till differences").filter({ visible: true })).toBeVisible();

  await page.getByRole("link", { name: "Role templates" }).click();
  await check(page, "appraisal-templates", project.name);
  await page.getByRole("link", { name: "Retail frontline staff" }).filter({ visible: true }).click();
  const form = page.getByRole("form", { name: "Retail frontline staff" });
  await form.getByLabel("Weight (%)").first().fill("50");
  await expect(form.getByText("The weights total 110%. Take away 10% to reach 100%.")).toBeVisible();
  await check(page, "appraisal-template", project.name);
  await form.getByLabel("Weight (%)").nth(1).fill("20");
  await form.getByRole("button", { name: /^Save/ }).click();
  await expect(form.getByText("Saved.")).toBeVisible();

  await page.getByRole("link", { name: "Competencies" }).click();
  await page.getByRole("link", { name: "Teamwork" }).filter({ visible: true }).click();
  await expect(page.getByLabel("What a rating of 5 looks like")).toBeVisible();
  await check(page, "appraisal-competency", project.name);
  await page.getByRole("link", { name: "Scoring" }).click();
  const parts = page.getByRole("form", { name: "Parts of a score" });
  await parts.getByLabel("KPIs (%)").fill("70");
  await parts.getByRole("button", { name: /^Save/ }).click();
  await expect(parts.getByText("The two parts must total 100%.").first()).toBeVisible();
  await parts.getByLabel("Competencies (%)").fill("30");
  await parts.getByRole("button", { name: /^Save/ }).click();
  await expect(parts.getByText("Saved.")).toBeVisible();
  await check(page, "appraisal-scoring", project.name);

  await signInAs(page, "demo-auditor");
  await page.goto("/appraisals/library?tab=scoring");
  await expect(page.getByText("Only Group HR can change it.")).toBeVisible();
  await expect(page.getByLabel("KPIs (%)")).toBeDisabled();
  await expect(page.getByRole("button", { name: /^Save|^Confirm/ })).toHaveCount(0);
});

for (const [person, paths] of [
  ["demo-staff", ["/appraisals/team", "/appraisals/cycles", "/appraisals/library", "/appraisals/AP-0001"]],
  ["demo-unit-manager", ["/appraisals/cycles", "/appraisals/library"]],
  ["demo-hod", ["/appraisals", "/appraisals/AP-0001"]],
] as const) {
  test.describe(() => {
    // The browser logs the refused request.
    test.use({ allowConsoleErrors: true });
    test(`typed addresses are refused like missing menu items: ${person}`, async ({ page }) => {
      await signInAs(page, person);
      for (const path of paths) {
        await page.goto(path);
        await expect(page.getByText("You do not have permission to open this page."), path).toBeVisible();
      }
    });
  });
}

test.describe(() => {
  test.use({ allowConsoleErrors: true });
  test("every screen shows an error with a retry", async ({ page }) => {
    await signInAs(page, "demo-hr");
    for (const path of ["/appraisals", "/appraisals/AP-0009", "/appraisals/team", "/appraisals/team?tab=reports", "/appraisals/cycles", "/appraisals/library", "/appraisals/library?tab=scoring", "/staff/demo-staff?tab=appraisals"]) {
      await page.goto(`${path}${path.includes("?") ? "&" : "?"}__fail=422`);
      await expect(page.getByRole("button", { name: "Try again" }).first(), path).toBeVisible();
    }
  });
});
