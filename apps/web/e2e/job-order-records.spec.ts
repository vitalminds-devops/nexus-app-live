import { expect, test, type Locator, type Page } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

let page: Page;
let viewer: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  page = await signIn(browser, "dispatch");
  viewer = await signIn(browser, "viewer");
});

test.afterAll(async () => {
  for (const p of [page, viewer]) await p?.context().close();
});

// A 1×1 PNG header: enough for the server's byte check.
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489", "hex");

const visible = (l: Locator) => l.filter({ visible: true });
const tab = (sheet: Locator, name: string) => sheet.getByRole("tablist", { name: "Job order records" }).getByRole("tab", { name, exact: true });

/** Opens Maria's job order sheet from the Usage tab (seed: dispatched to Crew Alpha, then resolved). */
async function openMaria(p: Page) {
  await p.goto("/warehouse/usage");
  const jo = visible(p.locator("tbody tr")).filter({ hasText: "Maria Dela Cruz" }).getByRole("cell").nth(1).getByRole("button");
  const joNumber = (await jo.textContent())!.trim();
  await jo.click();
  return p.getByRole("dialog", { name: joNumber });
}

test("the sheet opens on Overview; Dispatches lists the attempt and how it ended", async () => {
  const sheet = await openMaria(page);
  await expect(tab(sheet, "Overview")).toHaveAttribute("aria-selected", "true");
  await expect(sheet.getByRole("heading", { name: "Materials" })).toBeVisible();
  // Not a pull-out: no Pull-out tab.
  await expect(tab(sheet, "Pull-out")).toHaveCount(0);

  await tab(sheet, "Dispatches").click();
  const attempt = sheet.getByRole("listitem").filter({ hasText: "Attempt 1 · Crew Alpha" });
  await expect(attempt.getByText("Resolved", { exact: true })).toBeVisible();
  await expect(attempt.getByText(/^Ended /)).toBeVisible();
  await page.keyboard.press("Escape");
});

test("log a call", async () => {
  const sheet = await openMaria(page);
  await tab(sheet, "Calls").click();
  await expect(sheet.getByText("No calls logged.", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Log a call" }).click();

  const dialog = page.getByRole("dialog", { name: "Log a call" });
  const save = dialog.getByRole("button", { name: "Log call" });
  await expect(save).toBeDisabled();
  await dialog.getByLabel("Result").selectOption({ label: "Busy tone" });
  await dialog.getByLabel("Remarks").fill("Will try again after lunch");
  await save.click();
  await expect(dialog).toBeHidden();

  const call = sheet.getByRole("listitem").filter({ hasText: "Will try again after lunch" });
  await expect(call.getByText("Busy tone", { exact: true })).toBeVisible();
  // The author is the caller, not something the form sends.
  await expect(call.getByText(/· Dina Cruz$/)).toBeVisible();
  await page.keyboard.press("Escape");
});

test("upload, download and remove an attachment", async () => {
  const sheet = await openMaria(page);
  await tab(sheet, "Files").click();
  await expect(sheet.getByText("No attachments.", { exact: true })).toBeVisible();
  await sheet.getByLabel("Attachment file").setInputFiles({ name: "site-photo.png", mimeType: "image/png", buffer: PNG });
  await expect(sheet.getByRole("listitem").filter({ hasText: "site-photo.png" })).toBeVisible();

  const download = page.waitForEvent("download");
  await sheet.getByRole("button", { name: "Download site-photo.png" }).click();
  expect((await download).suggestedFilename()).toBe("site-photo.png");

  await sheet.getByRole("button", { name: "Remove site-photo.png" }).click();
  await page.getByRole("alertdialog", { name: "Remove site-photo.png?" }).getByRole("button", { name: "Remove", exact: true }).click();
  await expect(sheet.getByText("No attachments.", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
});

test("a viewer reads the tabs without the buttons", async () => {
  const sheet = await openMaria(viewer);
  await tab(sheet, "Calls").click();
  await expect(sheet.getByText("Busy tone", { exact: true })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Log a call" })).toHaveCount(0);
  await tab(sheet, "Files").click();
  await expect(sheet.getByText("No attachments.", { exact: true })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Upload/ })).toHaveCount(0);
  await viewer.keyboard.press("Escape");
});

test("fill in Jose's pull-out record", async () => {
  await page.goto("/job-orders?type=MODEM_PULL_OUT");
  await visible(page.locator("tbody tr")).filter({ hasText: "Jose Rizal" }).click();
  const sheet = page.getByRole("dialog").filter({ hasText: "Modem pull-out · Jose Rizal" });
  await tab(sheet, "Pull-out").click();
  await expect(sheet.getByText("Not received in the warehouse yet.", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Edit pull-out" }).click();

  const dialog = page.getByRole("dialog", { name: "Edit pull-out" });
  await dialog.getByLabel("Modem serial").fill("OLD-MODEM-77");
  await dialog.getByLabel("Modem condition").fill("Working, no adapter");
  await dialog.getByLabel("Special instruction").fill("Call before visiting");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  const row = (label: string) => sheet.locator("dl > div").filter({ has: page.locator("dt", { hasText: label }) }).locator("dd");
  await expect(row("Modem serial")).toHaveText("OLD-MODEM-77");
  await expect(row("Modem condition")).toHaveText("Working, no adapter");
  await expect(row("Special instruction")).toHaveText("Call before visiting");
  await expect(row("Remarks")).toHaveText("—");
});

test("receive Jose's unit into the main warehouse", async () => {
  const sheet = page.getByRole("dialog").filter({ hasText: "Modem pull-out · Jose Rizal" });
  await sheet.getByRole("button", { name: "Receive unit" }).click();

  const dialog = page.getByRole("dialog", { name: "Receive unit" });
  const serial = dialog.getByLabel("Serial number");
  const save = dialog.getByRole("button", { name: "Receive unit" });
  // Prefilled from the record; the typed number is no unit in stock.
  await expect(serial).toHaveValue("OLD-MODEM-77");
  await expect(dialog.getByText("Not found", { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();
  // Seed: Maria's unit is installed, but at another customer; the server refuses it.
  await serial.fill("HWTC5A3C1000");
  await expect(dialog.getByText("Installed · ONU-HG8145", { exact: true })).toBeVisible();
  await dialog.getByLabel("Receiving location").selectOption({ label: "Main warehouse" });
  await save.click();
  await expect(page.getByText("The serial is not installed at this customer")).toBeVisible();

  // Seed: Jose's usage installed HWTC5A3C1001.
  await serial.fill("HWTC5A3C1001");
  await expect(dialog.getByText("Installed · ONU-HG8145", { exact: true })).toBeVisible();
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Unit received at Main warehouse")).toBeVisible();

  await expect(sheet.getByText(/^Received in the warehouse /)).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Receive unit" })).toHaveCount(0);
  const row = sheet.locator("dl > div").filter({ has: page.locator("dt", { hasText: "Modem serial" }) }).locator("dd");
  await expect(row).toHaveText("HWTC5A3C1001");
  // The received serial is locked.
  await sheet.getByRole("button", { name: "Edit pull-out" }).click();
  await expect(page.getByRole("dialog", { name: "Edit pull-out" }).getByLabel("Modem serial")).toBeDisabled();
  await page.keyboard.press("Escape");
});
