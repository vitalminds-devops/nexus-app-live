import { expect, test, type Page, type Route } from "@playwright/test";
import { API, WEB, captureFailures, clearDay, pickDay, resetAndSeed, signIn, warehouseTab } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

const CORS = { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" };
const unavailable = (page: Page, path: RegExp) =>
  page.route((u) => u.origin === API && path.test(u.pathname), (r: Route) => (r.request().method() === "GET" ? r.fulfill({ status: 503, headers: CORS, json: { message: "Controlled read failure" } }) : r.fallback()));
// The seed's transfer of five modems; the newest transfer is a connector issue, so target this one by its remarks.
const ISSUE = "Issue to Crew Alpha";
// A mid-June day a year after or before today, so the seeded (current) transfers sit between them whenever this runs.
const yearsFromToday = (n: number) => `${new Date().getFullYear() + n}-06-15`;

let page: Page;
test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  page = await signIn(browser, "inventory");
});
test.afterAll(async () => {
  await page?.context().close();
});

for (const scheme of ["light", "dark"] as const) {
  test(`list, open with the keyboard and close (${scheme})`, async () => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/warehouse/transfers");
    await expect(warehouseTab(page, "Transfers")).toHaveAttribute("aria-current", "page");
    const row = page.locator("tbody tr").filter({ hasText: ISSUE }).getByRole("button").first();
    await row.focus();
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog");
    await expect(sheet).toContainText(ISSUE);
    await expect(sheet).toContainText(/HWTC5A3C/); // Geist Mono serials
    await expect(sheet).toContainText("Transfers can't be edited");
    await expect(page).toHaveURL(/\?open=/);
    await page.screenshot({ path: test.info().outputPath(`transfers-${scheme}.png`), fullPage: true });
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(row).toBeFocused();
  });
}

test("filters narrow the rows and an empty result says so", async () => {
  await page.goto("/warehouse/transfers");
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await page.getByLabel("From location").selectOption({ label: "Crew Alpha" });
  await expect(page.getByText("No transfer matches these filters.")).toBeVisible();
  await page.getByLabel("From location").selectOption({ label: "Main warehouse" });
  await expect(rows).toHaveCount(2);
  // Dates: after the seeded transfers, or before them, nothing matches; clearing brings them back.
  const empty = page.getByText("No transfer matches these filters.");
  const fromDate = page.getByRole("button", { name: /^From date/ });
  const toDate = page.getByRole("button", { name: /^To date/ });
  await pickDay(page, fromDate, yearsFromToday(1));
  await expect(empty).toBeVisible();
  await clearDay(fromDate);
  await expect(rows).toHaveCount(2);
  await pickDay(page, toDate, yearsFromToday(-1));
  await expect(empty).toBeVisible();
  await clearDay(toDate);
  await expect(rows).toHaveCount(2);
});

test("New transfer is offered to staff and lands on the saved transfer's sheet", async () => {
  await page.goto("/warehouse/transfers");
  await page.getByRole("link", { name: "New transfer" }).click();
  await page.getByLabel("From", { exact: true }).selectOption({ label: "Main warehouse" });
  await page.getByLabel("To", { exact: true }).selectOption({ label: "Crew Alpha" });
  await page.getByLabel("Remarks", { exact: true }).fill("History spec transfer");
  await page.getByLabel("Add material").selectOption({ label: "FC-SC-APC · Fast connector, SC/APC" });
  await page.getByLabel(/^Quantity/).fill("1");
  await page.getByRole("button", { name: "Save transfer" }).click();
  await expect(page).toHaveURL(/\/warehouse\/transfers\?open=/);
  await expect(page.getByRole("dialog")).toContainText("History spec transfer");
});

test("a deep link opens the sheet and Escape returns focus to its row", async () => {
  await page.goto("/warehouse/transfers");
  const href = await page.locator("tbody tr").filter({ hasText: "History spec transfer" }).getByRole("button").first().getAttribute("id");
  await page.goto(`/warehouse/transfers?open=${href!.replace("transfer-", "")}`);
  await expect(page.getByRole("dialog")).toContainText("History spec transfer");
  await page.keyboard.press("Escape");
  await expect(page.locator(`#${href}`)).toBeFocused();
});

test("a failed list shows the error with Retry", async () => {
  await unavailable(page, /^\/transfers$/);
  try {
    await page.goto("/warehouse/transfers");
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  } finally {
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

test("viewers have no New transfer button", async ({ browser }) => {
  const viewer = await signIn(browser, "viewer");
  await viewer.goto("/warehouse/transfers");
  await expect(viewer.locator("tbody tr").first()).toBeVisible();
  await expect(viewer.getByRole("link", { name: "New transfer" })).toHaveCount(0);
  await viewer.context().close();
});

test("on a phone nothing scrolls sideways and the tab bar scrolls inside its box", async ({ browser }) => {
  const phone = await signIn(browser, "inventory", { width: 390, height: 844 });
  await phone.goto("/warehouse/transfers");
  await expect(phone.locator("tbody tr").first()).toBeVisible();
  expect(await phone.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  expect(await phone.getByRole("navigation", { name: "Warehouse" }).evaluate((n) => n.scrollWidth > n.clientWidth)).toBe(true);
  await phone.context().close();
});
