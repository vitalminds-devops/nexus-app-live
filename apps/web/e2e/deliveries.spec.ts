import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

let page: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  page = await signIn(browser, "inventory");
});

test.afterAll(async () => {
  await page?.context().close();
});

// Next keeps the previous page mounted but hidden after a client-side navigation.
const visible = (l: Locator) => l.filter({ visible: true });
const location = () => visible(page.getByLabel("Location", { exact: true }));
const scanInput = () => page.getByLabel("ONU-HG8145 serials", { exact: true });
const serialRows = () => page.locator("li").filter({ has: page.getByRole("button", { name: /^Remove / }) });
const save = () => page.getByRole("button", { name: "Save delivery" });
const sheet = () => page.getByRole("dialog");

test("Save says a location is missing", async () => {
  await page.goto("/warehouse/deliveries/new");
  await expect(page.getByText("Pick a location to save.")).toBeVisible();
  await expect(save()).toBeDisabled();
});

test("pasted serials skip blanks and repeats", async () => {
  await location().selectOption({ label: "Main warehouse" });
  await page.getByLabel("Add material").selectOption({ label: "ONU-HG8145 · GPON ONU modem, dual band" });
  await page.getByRole("button", { name: "Paste a list" }).click();
  await page.getByLabel("Paste ONU-HG8145 serials").fill("NEW-001\tAA:00:00:00:00:01\nNEW-002\n\nNEW-001");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(serialRows()).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Remove NEW-002", exact: true })).toBeVisible();
  const first = serialRows().filter({ has: page.getByRole("button", { name: "Remove NEW-001", exact: true }) });
  // The MAC after the tab is its own field, not part of the serial.
  await expect(first.getByText("NEW-001", { exact: true })).toBeVisible();
  await expect(first.getByText("AA:00:00:00:00:01", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("NEW-001 Scanned twice");
});

test("a serial already in stock is flagged and blocks Save", async () => {
  await scanInput().fill("HWTC5A3C1010");
  await scanInput().press("Enter");
  // Seed: the delivery into Main warehouse holds HWTC5A3C1000…101D.
  await expect(serialRows().filter({ hasText: "HWTC5A3C1010" })).toContainText("Already in stock records");
  await expect(scanInput()).toBeFocused();
  await expect(save()).toBeDisabled();
  await expect(page.getByText("Remove the flagged serials to save.")).toBeVisible();
});

test("saving opens the delivery panel", async () => {
  await page.getByRole("button", { name: "Remove HWTC5A3C1010" }).click();
  await save().click();
  await expect(page).toHaveURL(/\/warehouse\/deliveries\?open=/);
  await expect(page.getByText("Delivery saved. Attach its documents here.", { exact: true })).toBeVisible();
  await expect(sheet()).toContainText("NEW-001");
  await expect(sheet()).toContainText("NEW-002");
});

test("a document uploads, downloads and is removed", async () => {
  const chooser = page.waitForEvent("filechooser");
  await sheet().getByRole("button", { name: "Upload" }).click();
  await (await chooser).setFiles(path.join(__dirname, "fixtures/sample.pdf"));
  await expect(sheet().getByText("sample.pdf", { exact: true })).toBeVisible();

  const download = page.waitForEvent("download");
  await sheet().getByRole("button", { name: "Download sample.pdf" }).click();
  expect((await download).suggestedFilename()).toBe("sample.pdf");

  await sheet().getByRole("button", { name: "Remove sample.pdf" }).click();
  // Removal is confirmed in an Alert Dialog (UI/UX 04E W8).
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(sheet().getByText("No documents attached.")).toBeVisible();
  await expect(sheet().getByText("sample.pdf", { exact: true })).toHaveCount(0);
});

test("New delivery starts empty after a save", async () => {
  await page.keyboard.press("Escape");
  await expect(sheet()).toHaveCount(0);
  await visible(page.getByRole("link", { name: "New delivery" })).click();
  await expect(page).toHaveURL(/\/warehouse\/deliveries\/new$/);
  await expect(location()).toHaveValue("");
  await expect(visible(page.getByRole("button", { name: "Remove ONU-HG8145" }))).toHaveCount(0);
  await expect(visible(serialRows())).toHaveCount(0);
});
