import { expect, test, type Page } from "@playwright/test";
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

const rows = () => page.locator("tbody tr");

test("search finds a serial regardless of case", async () => {
  await page.goto("/warehouse/serials");
  await page.getByLabel("Search serial numbers").fill("hwtc5a3c1010");
  // All 30 seeded serials share the HWTC5A3C10 prefix, so only the full serial narrows the list to one row.
  await expect(rows()).toHaveCount(1);
  await expect(rows().first()).toContainText("HWTC5A3C1010");
});

test("status filter Installed", async () => {
  await page.getByLabel("Search serial numbers").fill("");
  await page.getByLabel("Status").selectOption({ label: "Installed" });
  // Seed: usages installed 1000 and 1001 (1002 was reversed).
  await expect(rows()).toHaveCount(2);
  await expect(rows().filter({ hasText: "HWTC5A3C1000" })).toHaveCount(1);
  await expect(rows().filter({ hasText: "HWTC5A3C1001" })).toHaveCount(1);
});

test("location filter Crew Alpha shows only crew serials", async () => {
  await page.getByLabel("Status").selectOption({ label: "All statuses" });
  await page.getByLabel("Location", { exact: true }).selectOption({ label: "Crew Alpha" });
  // Seed: 1002 to 1004 are at Crew Alpha.
  await expect(rows()).toHaveCount(3);
  await expect(rows().filter({ hasNotText: "Crew Alpha" })).toHaveCount(0);
});

test("Next then Previous changes then restores the first row", async () => {
  await page.getByLabel("Location", { exact: true }).selectOption({ label: "All locations" });
  await page.getByLabel("Search serial numbers").fill("");
  // 30 seeded serials, 25 per page.
  await expect(rows()).toHaveCount(25);
  const firstSerial = () => rows().first().getByRole("cell").first();
  const before = await firstSerial().innerText();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(firstSerial()).not.toHaveText(before);
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(firstSerial()).toHaveText(before);
});

test("Reels tab shows R-0001", async () => {
  await page.getByRole("tab", { name: "Reels" }).click();
  await expect(page.getByRole("cell", { name: "R-0001", exact: true })).toBeVisible();
});
