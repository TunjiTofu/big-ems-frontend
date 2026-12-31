import { type Page, expect } from "@playwright/test";
import { choose, expectAccessible, expectNoSidewaysScroll, test } from "./helpers";

async function openGallery(page: Page) {
  await page.goto("/dev/components");
  await expect(page.getByRole("heading", { level: 1, name: "Shared components" })).toBeVisible();
}

test("the gallery fits the screen and is accessible", async ({ page }, { project }) => {
  await openGallery(page);
  await expect(page.getByText("Waiting for 20 hours.")).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
  await page.screenshot({ path: `test-results/screens/components-${project.name}.png`, fullPage: true });
});

test("the table sorts and pages", async ({ page }, { project }) => {
  await openGallery(page);
  const section = page.getByRole("region", { name: "Data table" });
  if (project.name === "phone") {
    await choose(section, "Sort by", "Amount, first to last");
    await expect(section.getByRole("list", { name: "Requisitions" }).getByRole("listitem").first()).toContainText("RQ-0028");
  } else {
    await section.getByRole("button", { name: "Amount" }).first().click();
    await expect(section.getByRole("columnheader", { name: "Amount" }).first()).toHaveAttribute("aria-sort", "ascending");
    await expect(section.getByRole("row").nth(1)).toContainText("RQ-0028");
  }
  await expect(section.getByText("1–5 of 13")).toBeVisible();
  await section.getByRole("button", { name: "Next" }).click();
  await expect(section.getByText("6–10 of 13")).toBeVisible();
});

test("people and units can be picked by keyboard", async ({ page }) => {
  await openGallery(page);
  const officer = page.getByLabel("Relief officer");
  await officer.click();
  await officer.pressSequentially("BIG-0041");
  await expect(page.getByRole("option")).toHaveCount(1);
  await expect(page.getByRole("option")).toContainText("Attendant · Restaurants");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(officer).toHaveValue("Halima Ibekwusi");
  await expect(page.getByText("Chosen: BIG-0041")).toBeVisible();

  const department = page.getByLabel("Department", { exact: true });
  await department.click();
  await expect(page.getByRole("option")).toHaveCount(3);
  await department.pressSequentially("kitchen");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(department).toHaveValue("Kitchen and bar");
});

test("dates can be picked from the calendar, with holidays named", async ({ page }) => {
  await openGallery(page);
  await page.getByRole("button", { name: "Pick dates" }).first().click();
  await expect(page.getByRole("button", { name: /26 Mar 2027, public holiday: Good Friday/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /27 Mar 2027, not a working day/ })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
  await page.screenshot({ path: `test-results/screens/calendar-${test.info().project.name}.png` });
});

test("a failed upload can be tried again and removed", async ({ page }) => {
  await openGallery(page);
  const section = page.getByRole("region", { name: "File upload" });
  await section.locator("input[type=file]").first().setInputFiles([
    { name: "quotation.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF sample") },
    { name: "app.exe", mimeType: "application/octet-stream", buffer: Buffer.from("x") },
  ]);
  await expect(section.getByText("This type of file is not accepted.")).toBeVisible();
  await section.getByRole("button", { name: "Try again: quotation.pdf" }).click();
  await expect(section.getByText("Uploaded: 1.")).toBeVisible();
  await section.getByRole("button", { name: "Remove quotation.pdf" }).click();
  await expect(section.getByText("Uploaded: 0.")).toBeVisible();
});

test("line items add up and focus follows the work", async ({ page }) => {
  await openGallery(page);
  const section = page.getByRole("region", { name: "Line items editor" });
  await section.getByRole("button", { name: "Add line" }).click();
  await expect(section.getByLabel("Item").last()).toBeFocused();
  await section.getByLabel("Quantity").last().fill("2.5");
  await section.getByLabel("Estimated unit cost").last().fill("1000");
  await expect(section.getByText("₦47,500").last()).toBeVisible();
  await section.getByRole("button", { name: "Remove line 3" }).click();
  await expect(section.getByRole("button", { name: "Add line" })).toBeFocused();
});

test("returning a request needs a comment", async ({ page }, { project }) => {
  await openGallery(page);
  const section = page.getByRole("region", { name: "Approval actions" });
  await section.getByRole("button", { name: "Return" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Return ₦305,000" }).click();
  await expect(dialog.getByText("Write a comment that says what needs to change.")).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: `test-results/screens/approval-dialog-${project.name}.png` });
  await dialog.getByLabel("Comment").fill("Attach the quotation.");
  await dialog.getByRole("button", { name: "Return ₦305,000" }).click();
  await expect(section.getByText(/Already returned by you/)).toBeVisible();
});
