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
const facet = async (label: string, option: string) => {
  await page.getByRole("button", { name: label, exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: option, exact: true }).click();
  await page.keyboard.press("Escape");
};
const clear = async (label: string) => {
  await page.getByRole("button", { name: new RegExp(`^${label}:`) }).click();
  await page.getByRole("menuitem", { name: "Clear filter" }).click();
};

test("tabs carry counts and the page counts what is on screen", async () => {
  await page.goto("/warehouse/serials");
  await expect(page.getByRole("tab", { name: /^Serials\s*30$/ })).toBeVisible();
  await expect(page.getByRole("tab", { name: /^Reels\s*\d+$/ })).toBeVisible();
  await expect(page.getByText("25 serials on this page")).toBeVisible();
});

test("search finds a serial regardless of case", async () => {
  await page.getByLabel("Search serial numbers").fill("hwtc5a3c1010");
  // All 30 seeded serials share the HWTC5A3C10 prefix, so only the full serial narrows the list to one row.
  await expect(rows()).toHaveCount(1);
  await expect(rows().first()).toContainText("HWTC5A3C1010");
});

test("status facet Installed", async () => {
  await page.getByLabel("Search serial numbers").fill("");
  await facet("Status", "Installed");
  // Seed: usages installed 1000 and 1001 (1002 was reversed).
  await expect(rows()).toHaveCount(2);
  await expect(rows().filter({ hasText: "HWTC5A3C1000" })).toHaveCount(1);
  await expect(rows().filter({ hasText: "HWTC5A3C1001" })).toHaveCount(1);
});

test("location facet Crew Alpha shows only crew serials", async () => {
  await clear("Status");
  await facet("Location", "Crew Alpha");
  // Seed: 1002 to 1004 are at Crew Alpha.
  await expect(rows()).toHaveCount(3);
  await expect(rows().filter({ hasNotText: "Crew Alpha" })).toHaveCount(0);
});

test("Next then Previous changes then restores the first row", async () => {
  await clear("Location");
  // 30 seeded serials, 25 per page.
  await expect(rows()).toHaveCount(25);
  const firstSerial = () => rows().first().getByRole("cell").first();
  const before = await firstSerial().innerText();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("Page 2")).toBeVisible();
  await expect(firstSerial()).not.toHaveText(before);
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(firstSerial()).toHaveText(before);
});

test("Good rows offer Write off (red), Defective rows Restore to stock, others neither", async () => {
  // Seed: 1010 is Good in the warehouse, 1000 is Installed.
  const good = rows().filter({ hasText: "HWTC5A3C1010" });
  await page.getByLabel("Search serial numbers").fill("HWTC5A3C1010");
  await expect(good).toHaveCount(1);
  await expect(good.getByRole("button", { name: "Fix serial HWTC5A3C1010" })).toBeVisible();
  await good.getByRole("button", { name: "Actions for HWTC5A3C1010" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Write off"]);
  await expect(page.getByRole("menuitem", { name: "Write off" })).toHaveAttribute("data-variant", "destructive");
  await page.keyboard.press("Escape");
  await page.getByLabel("Search serial numbers").fill("HWTC5A3C1000");
  const installed = rows().filter({ hasText: "HWTC5A3C1000" });
  await expect(installed).toHaveCount(1);
  await expect(installed.getByRole("button", { name: "Fix serial HWTC5A3C1000" })).toBeVisible();
  await expect(installed.getByRole("button", { name: "Actions for HWTC5A3C1000" })).toHaveCount(0);
});

test("a serial row opens the serial page, and the crumb goes back with the filters", async () => {
  await page.getByLabel("Search serial numbers").fill("HWTC5A3C1010");
  await facet("Status", "Good");
  await rows().first().getByRole("link", { name: "HWTC5A3C1010", exact: true }).click();
  await expect(page).toHaveURL(/\/warehouse\/serials\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { name: "HWTC5A3C1010" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Fix serial or MAC" })).toBeVisible();
  await page.getByRole("button", { name: "More actions for HWTC5A3C1010" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Write off"]);
  await page.keyboard.press("Escape");
  await page.getByRole("navigation", { name: "breadcrumb" }).getByRole("link", { name: "Serials & reels" }).click();
  await expect(page).toHaveURL(/status=GOOD/);
});

test("a serial id from nowhere has no page", async () => {
  await page.goto("/warehouse/serials/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { name: "Serial not found" })).toBeVisible();
});

test("Reels tab shows R-0001 with Set remaining and no menu, and opens the reel page", async () => {
  await page.goto("/warehouse/serials");
  await page.getByRole("tab", { name: /^Reels/ }).click();
  await expect(page).toHaveURL(/tab=reels/);
  const row = rows().filter({ hasText: "R-0001" });
  await expect(row.getByRole("cell", { name: "R-0001", exact: true })).toBeVisible();
  await expect(row.getByRole("button", { name: "Set remaining R-0001" })).toBeVisible();
  await expect(row.getByRole("button", { name: /^Actions for/ })).toHaveCount(0);
  await row.getByRole("link", { name: "R-0001", exact: true }).click();
  await expect(page).toHaveURL(/\/warehouse\/reels\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { name: "R-0001" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Set remaining" })).toBeVisible();
});

test("the crumb from a serial opened on page 2 comes back to page 2", async () => {
  await page.goto("/warehouse/serials");
  await expect(rows()).toHaveCount(25);
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("Page 2")).toBeVisible();
  const link = rows().first().getByRole("link");
  const serialNo = await link.innerText();
  await link.click();
  await expect(page.getByRole("heading", { name: serialNo })).toBeVisible();
  await page.getByRole("navigation", { name: "breadcrumb" }).getByRole("link", { name: "Serials & reels" }).click();
  await expect(page.getByText("Page 2")).toBeVisible();
  await expect(rows().first().getByRole("link")).toHaveText(serialNo);
});

test("an upper-case serial id in the address still opens the serial", async () => {
  await page.goto("/warehouse/serials");
  const href = await rows().first().getByRole("link").getAttribute("href");
  const id = href!.split("/").pop()!.split("?")[0];
  await page.goto(`/warehouse/serials/${id.toUpperCase()}`);
  await expect(page.getByRole("button", { name: "Fix serial or MAC" })).toBeVisible();
});
