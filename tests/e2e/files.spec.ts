import { type Locator, type Page, expect } from "@playwright/test";
import { addDays, todayInLagos } from "../../lib/dates";
import { formatDate } from "../../lib/format";
import { check, choose, section, signInAs, test } from "./helpers";

const main = (page: Page) => page.getByRole("main");
const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const button = (within: Page | Locator, name: string | RegExp) => within.getByRole("button", { name, exact: true });
const link = (page: Page, name: string | RegExp) => main(page).getByRole("link", { name }).locator("visible=true").first();
const refused = (page: Page) => page.getByText("You do not have permission to open this page.");
/** The sample Unit Manager of the supermarket. */
const MANAGER = "Gbenga Garbaniyo";
const title = (page: Page, name: string) => expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
const soon = (days: number) => formatDate(addDays(todayInLagos(), days));
const menu = async (page: Page, item: string) => {
  await button(page, "More actions").click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
};
const pick = (page: Page, name: string, text = "sample text", index = 0) => main(page).locator('input[type="file"]').nth(index).setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/v1/dev/reset")).status()).toBe(204);
});

test("journey 6: a file is shared as view only; the other person can open it but not change it", async ({ page }, { project }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/files");
  await expect(link(page, /Shelf plan draft/)).toBeVisible();
  await expect(button(page, "Upload")).toBeEnabled();
  await check(page, "files", project.name);
  await link(page, /Shelf plan draft/).click();
  await expect(page.getByRole("heading", { name: "Shelf plan draft.xlsx" })).toBeVisible();
  await button(section(page, "Who has access"), "Share").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Name of the person" }).fill(MANAGER);
  await page.getByRole("option", { name: new RegExp(MANAGER) }).click();
  await expect(dialog.getByRole("status").filter({ hasText: /will be able to open it but not change it\.$/ })).toBeVisible();
  await check(page, "file-share", project.name);
  await button(dialog, "Share").click();
  await expect(status(page, /is shared with/)).toBeVisible();
  const { pathname } = new URL(page.url());

  await signInAs(page, "demo-unit-manager");
  await page.goto("/notifications");
  await expect(main(page).getByText(/shared Shelf plan draft\.xlsx with you/)).toBeVisible();
  await page.goto("/files?view=shared");
  await link(page, /Shelf plan draft/).click();
  await expect(page).toHaveURL(new RegExp(`${pathname}$`));
  await expect(page.getByRole("link", { name: "Download", exact: true })).toBeVisible();
  await expect(button(page, "More actions")).toBeHidden();
  await expect(button(page, "Add a new version")).toBeHidden();
  await expect(button(page, "Share")).toBeHidden();
  const id = pathname.split("/").at(-1);
  expect((await page.request.patch(`/api/v1/files/${id}`, { data: { name: "Mine.xlsx" } })).status()).toBe(403);
});

test("a unit is counted before a file is shared with it", async ({ page }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/files");
  await link(page, /Shift notes/).click();
  await title(page, "Shift notes");
  await menu(page, "Share this folder");
  const dialog = page.getByRole("dialog");
  await choose(dialog, "Share with", "A department");
  await choose(dialog, "Department", "Checkout, Supermarket");
  await dialog.getByRole("radio", { name: /^Edit/ }).check();
  await expect(dialog.getByText(/^Everyone in Checkout \(\d+ people\) will be able to edit\.$/)).toBeVisible();
  await dialog.getByLabel("Last day", { exact: false }).first().fill(soon(-1));
  await expect(dialog.getByText(/This date is in the past/)).toBeVisible();
  await dialog.getByLabel("Last day", { exact: false }).first().fill(soon(7));
  await expect(dialog.getByText(`will be able to edit until ${soon(7)}.`)).toBeVisible();
  await button(dialog, "Share").click();
  await expect(status(page, "Shift notes is shared with Checkout.")).toBeVisible();
});

test.describe("when the connection drops", () => {
  test.use({ allowConsoleErrors: true });
  test("files upload, go on after a dropped connection, and ask about a name that is taken", async ({ page }, { project }) => {
    await signInAs(page, "demo-staff");
    await page.goto("/files");
    let drops = 1;
    await page.route(/\/files\/uploads\/[^/]+\?offset=/, (route) => (drops-- > 0 ? route.abort() : route.continue()));
    await pick(page, "Price check.txt", "x".repeat(300_000));
    const uploads = section(page, "Uploads");
    await expect(uploads.getByText(/The connection dropped/)).toBeVisible();
    await expect(uploads.getByText(/^Arrived in My files/)).toBeVisible({ timeout: 15_000 });
    await expect(main(page).getByText("Checking for viruses").locator("visible=true").first()).toBeVisible();
    await expect(main(page).getByText("Checking for viruses").locator("visible=true")).toHaveCount(0, { timeout: 15_000 });

    await pick(page, "Price check.txt", "newer");
    await expect(uploads.getByText("Price check.txt is already in My files.")).toBeVisible();
    await check(page, "file-upload-clash", project.name);
    await button(uploads, "Add as new version").click();
    await expect(uploads.getByText(/^Arrived in My files/)).toBeVisible();
    await link(page, /Price check/).click();
    await expect(section(page, "Versions").getByText("Version 2", { exact: true })).toBeVisible();

    await page.goto("/files");
    await pick(page, "run.exe");
    await expect(uploads.getByText(/This type of file is not accepted/)).toBeVisible();
    await pick(page, "eicar test.txt");
    await expect(main(page).getByText("Has a virus").locator("visible=true").first()).toBeVisible({ timeout: 15_000 });
    await link(page, /eicar test/).click();
    await expect(page.getByText("This file has a virus, so nobody can download it.", { exact: false })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download", exact: true })).toBeHidden();
  });
});

test("a file is previewed, commented on, checked out and gets an old version back", async ({ page }, { project }) => {
  await signInAs(page, "demo-unit-manager");
  await page.goto("/files?space=supermarket");
  await expect(main(page).getByText(/^Locked by /).locator("visible=true").first()).toBeVisible();
  await link(page, /Policies/).click();
  await link(page, /Staff handbook/).click();
  await expect(page.getByText(/^3 of \d pages$/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("img", { name: /^Page 1\./ })).toBeVisible();
  await page.waitForTimeout(800);
  await check(page, "file", project.name);
  await button(page, "Show more pages").click();
  await page.getByText("Read it as plain text").click();
  await expect(page.getByText(/The Supervisor signs every refund/)).toBeVisible();

  const comments = section(page, "Comments");
  await button(comments, "Add comment").click();
  await expect(comments.getByText("Write a comment.")).toBeVisible();
  await comments.getByLabel("Add a comment").fill("The till rule comes in January.");
  await button(comments, "Add comment").click();
  await expect(comments.getByRole("listitem").filter({ hasText: "The till rule comes in January." })).toBeVisible();

  await button(section(page, "Versions"), "Use again: version 1").click();
  await expect(section(page, "Versions").getByText("Version 3", { exact: true })).toBeVisible();
  await menu(page, "Check out");
  await expect(page.getByText(/^You checked this file out\./)).toBeVisible();
  const { pathname } = new URL(page.url());

  await signInAs(page, "demo-staff");
  await page.goto(pathname);
  await expect(page.getByText(/^Locked by .* You can still open and download it\.$/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Download", exact: true })).toBeVisible();
  await page.goto("/files?space=supermarket");
  await link(page, /Delivery photo/).click();
  await expect(page.getByRole("img", { name: "Delivery photo.png" })).toBeVisible();
});

test("a deleted file can be undone and restored, and an official record stays", async ({ page }, { project }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/files");
  await link(page, /Shelf plan draft/).click();
  await expect(page.getByText("1 of 1 page", { exact: true })).toBeVisible();
  await menu(page, "Delete");
  await expect(status(page, "Shelf plan draft.xlsx is in the recycle bin. It stays there for 30 days.")).toBeFocused();
  await expect(page).toHaveURL(/\/files$/);
  await expect(main(page).getByRole("link", { name: /Shelf plan draft/ })).toHaveCount(0);
  await button(page, "Undo").click();
  await expect(page.getByRole("heading", { name: "Shelf plan draft.xlsx" })).toBeVisible();

  await page.goto("/files/bin");
  await expect(button(page, "Restore Old shelf plan.xlsx").locator("visible=true")).toBeVisible();
  await check(page, "files-bin", project.name);
  await button(page, "Restore Old shelf plan.xlsx").locator("visible=true").click();
  await expect(status(page, "Old shelf plan.xlsx is back in My files.")).toBeVisible();
  await expect(page.getByText("The recycle bin is empty.")).toBeVisible();

  await signInAs(page, "demo-unit-manager");
  await page.goto("/files?space=supermarket");
  await link(page, /Fire safety certificate/).click();
  await expect(page.getByText(/^This is an official record\. Safety certificates are kept for 7 years\./)).toBeVisible();
  await button(page, "More actions").click();
  await expect(page.getByRole("menuitem", { name: "Rename" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Delete" })).toBeHidden();
});

test("search looks inside documents and finds only what the person may open", async ({ page }, { project }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/files");
  await main(page).getByRole("searchbox").fill("refund receipt");
  await page.keyboard.press("Enter");
  await expect(link(page, /Staff handbook/)).toBeVisible();
  await expect(main(page).getByRole("link", { name: /Budget notes/ })).toHaveCount(0);
  await button(page, "Grid").click();
  await expect(link(page, /Staff handbook/)).toBeVisible();
  await page.goto("/files?view=search&search=budget");
  await expect(page.getByText(/Nothing matches these filters: “budget”/)).toBeVisible();
  await page.goto("/files?space=supermarket&show=grid");
  await expect(link(page, /Delivery photo/)).toBeVisible();
  await expect(button(page, "Upload")).toBeEnabled();
  await check(page, "files-grid", project.name);
});

test("the Auditor opens private files, and it is written down", async ({ page }, { project }) => {
  await signInAs(page, "demo-auditor");
  await page.goto("/files/staff");
  await expect(main(page).getByText(/BIG-EMS writes down every file you open/)).toBeVisible();
  await check(page, "files-staff", project.name);
  const { data } = await (await page.request.get("/api/v1/files/oversight?perPage=100")).json();
  const { name } = data.find((person: { id: string }) => person.id === "demo-staff");
  await main(page).getByRole("searchbox", { name: "Find a person" }).fill(name);
  await link(page, name).click();
  await link(page, /Shelf plan draft/).click();
  await expect(page.getByText(/^This file is private to/)).toBeVisible();
  await page.goto("/files/reports");
  await expect(page.getByRole("heading", { name: "Room used by unit" })).toBeVisible();
  await check(page, "files-reports", project.name);

});

test.describe("typed addresses", () => {
  test.use({ allowConsoleErrors: true });
  test("nobody reaches a place that is not theirs", async ({ page }) => {
    await signInAs(page, "demo-staff");
    const { data } = await (await page.request.get("/api/v1/files?space=me")).json();
    await signInAs(page, "demo-hr");
    await page.goto(`/files/item/${data.find((item: { name: string }) => item.name === "Shelf plan draft.xlsx").id}`);
    await expect(refused(page)).toBeVisible();
  await signInAs(page, "demo-staff");
  for (const path of ["/files/staff", "/files/reports", "/files?space=guest-house", "/files?space=me:demo-finance"]) {
    await page.goto(path);
    await expect(refused(page), path).toBeVisible();
  }
  });
});

test.describe("outside BIG", () => {
  test.use({ allowConsoleErrors: true });
  test("a link for people outside BIG needs its password", async ({ page, browser }, { project }) => {
    await signInAs(page, "demo-admin");
    expect((await page.request.patch("/api/v1/settings/system", { data: { idleSignOutMinutes: 30, recycleBinDays: 30, storagePerPersonMb: 1024, storagePerUnitMb: 10240, outsideSharing: true } })).ok()).toBe(true);
    await signInAs(page, "demo-guest-house-manager");
    await page.goto("/files?space=guest-house");
    await link(page, /Group rates 2027/).click();
    await button(page, "Make a link").click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Password for the link").fill("guest-rates");
    await dialog.getByLabel("Last day").first().fill(soon(7));
    await button(dialog, "Make link").click();
    await expect(status(page, "The link is ready.")).toBeVisible();
    const file = await (await page.request.get(`/api/v1/files/${page.url().split("/").at(-1)}`)).json();
    const context = await browser.newContext();
    const visitor = await context.newPage();
    await visitor.goto(file.data.outsideLinks[0].address);
    await visitor.getByLabel("Password").fill("wrong-password");
    await button(visitor, "Open file").click();
    await expect(visitor.getByText(/This link or password does not work/)).toBeVisible();
    await check(visitor, "shared-file", project.name);
    await visitor.getByLabel("Password").fill("guest-rates");
    await visitor.keyboard.press("Enter");
    await expect(visitor.getByText("Group rates 2027.pdf")).toBeVisible();
    const download = visitor.waitForEvent("download");
    await visitor.getByRole("link", { name: "Download" }).click();
    expect((await download).suggestedFilename()).toBe("Group rates 2027.pdf");
    await context.close();
  });
});

test("by keyboard alone: a folder is made and opened", async ({ page }) => {
  await signInAs(page, "demo-staff");
  await page.goto("/files");
  await expect(button(page, "Upload")).toBeEnabled();
  await button(page, "More actions").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "New folder" })).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").focus();
  await page.keyboard.type("Shift/notes");
  await page.keyboard.press("Enter");
  await expect(dialog.getByText(/^Leave out these signs/)).toBeVisible();
  await dialog.getByLabel("Name").fill("Training");
  await page.keyboard.press("Enter");
  await expect(status(page, "The folder Training is in My files.")).toBeFocused();
  await link(page, /Training/).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Nothing here yet. Choose Upload, or drop files on this page.")).toBeVisible();
});
