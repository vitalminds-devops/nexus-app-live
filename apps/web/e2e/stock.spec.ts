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

const kpi = (label: string) => page.locator("[data-kpi-strip] > div").filter({ hasText: label }).locator(".tabular-nums").first();
const rowOf = (code: string) => page.getByRole("row", { name: new RegExp(code) });

test("the warehouse tab row links the sections and marks Stock current", async () => {
  await page.goto("/warehouse");
  const nav = page.getByRole("navigation", { name: "Warehouse" });
  for (const label of ["Setup", "Stock", "Serials & reels", "Deliveries", "Transfers", "Movements"]) await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Stock", exact: true })).toHaveAttribute("aria-current", "page");
});

test("KPI strip counts serialized units only: ONU 25 in warehouses, 3 with crews", async () => {
  await page.goto("/warehouse");
  // Seed: 30 delivered, 5 transferred to Crew Alpha, 2 installed by usages (1002 was reversed back to Crew Alpha).
  await expect(kpi("In warehouses")).toHaveText(/^25\s*pc$/);
  await expect(kpi("With crews")).toHaveText(/^3\s*pc$/);
  await expect(page.getByText(/\d+ total materials/)).toBeVisible();
});

test("Kind and Category facets narrow the list and clear again", async () => {
  await expect(rowOf("FC-SC-APC")).toBeVisible();
  await page.getByRole("button", { name: "Kind", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "Serialized" }).click();
  await page.keyboard.press("Escape");
  await expect(rowOf("ONU-HG8145")).toBeVisible();
  await expect(rowOf("FC-SC-APC")).toHaveCount(0);
  await page.getByRole("button", { name: "Kind: Serialized" }).click();
  await page.getByRole("menuitem", { name: "Clear filter" }).click();
  await expect(rowOf("FC-SC-APC")).toBeVisible();
  await page.getByRole("button", { name: "Category", exact: true }).click();
  await expect(page.getByRole("menuitemcheckbox").first()).toBeVisible();
  await page.keyboard.press("Escape");
});

test("a row has the pill Adjust stock and a menu with View movements, and no side panel", async () => {
  const row = rowOf("ONU-HG8145");
  await expect(row.getByRole("button", { name: "Adjust stock ONU-HG8145" })).toBeVisible();
  await row.getByRole("button", { name: "Actions for ONU-HG8145" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["View movements"]);
  await page.keyboard.press("Escape");
  await expect(page.locator("main aside")).toHaveCount(0);
});

test("View movements opens Movements for that material", async () => {
  await page.goto("/warehouse");
  await rowOf("ONU-HG8145").getByRole("button", { name: "Actions for ONU-HG8145" }).click();
  await page.getByRole("menuitem", { name: "View movements" }).click();
  await expect(page).toHaveURL(/\/warehouse\/movements\?materialId=/);
  await page.goBack();
});

test("a row opens the material page: KPI strip, Overview, Movements and Serials tabs", async () => {
  await page.goto("/warehouse");
  await rowOf("ONU-HG8145").getByRole("link", { name: "ONU-HG8145", exact: true }).click();
  await expect(page).toHaveURL(/\/warehouse\/stock\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { name: "ONU-HG8145" })).toBeVisible();
  await expect(kpi("In warehouses")).toHaveText(/^25\s*pc$/);
  await expect(kpi("Installed")).toHaveText(/^2\s*pc$/);
  await expect(page.getByRole("tab")).toHaveText(["Overview", "Movements", "Serials"]);
  // Balances: ONU 25 at Main warehouse, 3 at Crew Alpha (see the KPI test).
  const balance = (location: string) => page.getByRole("row").filter({ has: page.getByRole("cell", { name: location, exact: true }) });
  await expect(balance("Main warehouse")).toContainText(/25\s*pc/);
  await expect(balance("Crew Alpha")).toContainText(/3\s*pc/);
  await page.getByRole("tab", { name: "Movements" }).click();
  await expect(page.getByRole("tabpanel").getByRole("row").nth(1)).toBeVisible();
  await page.getByRole("tab", { name: "Serials" }).click();
  await expect(page.getByRole("link", { name: "Open Serials and reels" })).toBeVisible();
});

test("the back crumb returns to the Stock list with its filters", async () => {
  await page.goto("/warehouse");
  await page.getByRole("button", { name: "Kind", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "Serialized" }).click();
  await page.keyboard.press("Escape");
  await rowOf("ONU-HG8145").getByRole("link", { name: "ONU-HG8145", exact: true }).click();
  await page.getByRole("navigation", { name: "breadcrumb" }).getByRole("link", { name: "Stock" }).click();
  await expect(page).toHaveURL(/\/warehouse\?kind=SERIALIZED/);
  await expect(page.getByRole("button", { name: "Kind: Serialized" })).toBeVisible();
});

test("a material id from nowhere has no page", async () => {
  await page.goto("/warehouse/stock/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { name: "Material not found" })).toBeVisible();
});

test("Adjust stock: FC-SC-APC at Main warehouse -1 reads 479", async () => {
  await page.goto("/warehouse");
  await page.getByRole("button", { name: "Adjust stock FC-SC-APC" }).click();
  const dialog = page.getByRole("dialog");
  // Opened from a bulk material's row: the material is already chosen.
  await expect(dialog.getByLabel("Material")).toHaveValue(/.+/);
  await dialog.getByLabel("Location").selectOption({ label: "Main warehouse" });
  await dialog.getByLabel(/^Change/).fill("-1");
  await dialog.getByLabel("Reason").fill("Count correction");
  await dialog.getByRole("button", { name: "Adjust stock" }).click();
  await dialog.getByRole("button", { name: "Confirm adjustment" }).click();
  await expect(dialog).toBeHidden();
  // Seed: 500 delivered, 20 transferred to Crew Alpha: 480 at Main warehouse; the adjustment makes 479.
  await expect(rowOf("FC-SC-APC").getByRole("cell").nth(2)).toContainText("479");
});
