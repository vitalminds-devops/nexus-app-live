import { expect, test, type Locator, type Page } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn, warehouseTab } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

let pageA: Page;
let pageB: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  pageA = await signIn(browser, "inventory");
});

test.afterAll(async () => {
  await pageA?.context().close();
});

// Next keeps the previous page mounted but hidden after a client-side navigation.
const visible = (l: Locator) => l.filter({ visible: true });
const ONU = "ONU-HG8145 · GPON ONU modem, dual band";
const row = (page: Page, serial: string) => visible(page.locator("li").filter({ has: page.getByRole("button", { name: `Remove ${serial}` }) }));

async function startTransfer(page: Page, material: string) {
  await visible(page.getByLabel("From", { exact: true })).selectOption({ label: "Main warehouse" });
  await visible(page.getByLabel("To", { exact: true })).selectOption({ label: "Crew Alpha" });
  await visible(page.getByLabel("Remarks", { exact: true })).fill("Issue");
  await visible(page.getByLabel("Add material")).selectOption({ label: material });
}

async function scan(page: Page, serial: string) {
  const input = visible(page.getByLabel("ONU-HG8145 serials", { exact: true }));
  await input.fill(serial);
  await input.press("Enter");
}

test("scanned serials are checked at the source", async () => {
  await pageA.goto("/warehouse/transfers/new");
  await startTransfer(pageA, ONU);
  // Good units first: the lookup that flags the bad ones has answered for these too.
  await scan(pageA, "HWTC5A3C1006");
  await scan(pageA, "hwtc5a3c1007");
  await scan(pageA, "HWTC5A3C1001");
  await scan(pageA, "HWTC5A3C1003");
  // Seed: usage for Jose Rizal installed 1001; the transfer to Crew Alpha left 1003 there.
  await expect(row(pageA, "HWTC5A3C1001")).toContainText("Installed");
  await expect(row(pageA, "HWTC5A3C1003")).toContainText("At Crew Alpha");
  await expect(row(pageA, "HWTC5A3C1006")).not.toHaveAttribute("data-problem");
  // serial_no is citext: the lowercase scan matches HWTC5A3C1007.
  await expect(row(pageA, "hwtc5a3c1007")).not.toHaveAttribute("data-problem");
});

test("saving without the bad rows lands on the saved transfer", async () => {
  await pageA.getByRole("button", { name: "Remove HWTC5A3C1001" }).click();
  await pageA.getByRole("button", { name: "Remove HWTC5A3C1003" }).click();
  await pageA.getByRole("button", { name: "Save transfer" }).click();
  await expect(pageA).toHaveURL(/\/warehouse\/transfers\?open=/);
  await expect(pageA.getByText("Transfer saved", { exact: true })).toBeVisible();
  // The saved unit shows on Movements (out of Main warehouse, into Crew Alpha).
  await expect(visible(pageA.getByRole("row").filter({ hasText: "HWTC5A3C1006" })).first()).toBeVisible();
});

test("a unit moved from another tab is flagged on save", async () => {
  await pageA.goto("/warehouse/transfers/new");
  await startTransfer(pageA, ONU);
  await scan(pageA, "HWTC5A3C1008");
  await scan(pageA, "HWTC5A3C1009");

  // Same context, so both pages share the session cookie.
  pageB = await pageA.context().newPage();
  await pageB.goto("/warehouse/transfers/new");
  await startTransfer(pageB, ONU);
  await scan(pageB, "HWTC5A3C1008");
  await pageB.getByRole("button", { name: "Save transfer" }).click();
  await expect(pageB).toHaveURL(/\/warehouse\/transfers\?open=/);

  await pageA.getByRole("button", { name: "Save transfer" }).click();
  await expect(row(pageA, "HWTC5A3C1008")).toContainText("At Crew Alpha");
  await expect(row(pageA, "HWTC5A3C1009")).not.toHaveAttribute("data-problem");
  await expect(visible(pageA.getByLabel("Remarks", { exact: true }))).toHaveValue("Issue");
});

test("a bulk quantity above Available warns and is refused", async () => {
  await pageA.getByRole("button", { name: "Remove ONU-HG8145" }).click();
  await visible(pageA.getByLabel("Add material")).selectOption({ label: "FC-SC-APC · Fast connector, SC/APC" });
  await visible(pageA.getByLabel("Quantity (pc)")).fill("999");
  // Seed: 500 connectors delivered, 20 issued to Crew Alpha, leaves 480 at Main warehouse.
  await expect(pageA.getByText("Available: 480 pc", { exact: true })).toBeVisible();
  await expect(pageA.getByText("More than the 480 pc available at the source.", { exact: true })).toBeVisible();
  await pageA.getByRole("button", { name: "Save transfer" }).click();
  await expect(pageA.locator('[data-sonner-toast][data-type="error"]').filter({ hasText: "Not enough stock at the source location" })).toBeVisible();
  await expect(pageA).toHaveURL(/\/warehouse\/transfers\/new$/);
});

test("New transfer starts empty after a save", async () => {
  // pageB saved last; reach the form by client-side navigation, where the page stays mounted.
  // The saved transfer's sheet is open over the page.
  await expect(pageB.getByRole("dialog")).toBeVisible();
  await pageB.keyboard.press("Escape");
  await expect(pageB.getByRole("dialog")).toBeHidden();
  // Closing the sheet replaces the URL; let that land before navigating on.
  await expect(pageB).toHaveURL(/\/warehouse\/transfers$/);
  await warehouseTab(pageB, "Stock").click();
  await visible(pageB.getByRole("link", { name: "New transfer" })).click();
  await expect(pageB).toHaveURL(/\/warehouse\/transfers\/new$/);
  await expect(visible(pageB.getByLabel("From", { exact: true }))).toHaveValue("");
  await expect(visible(pageB.getByLabel("To", { exact: true }))).toHaveValue("");
  await expect(visible(pageB.getByLabel("Remarks", { exact: true }))).toHaveValue("");
});
