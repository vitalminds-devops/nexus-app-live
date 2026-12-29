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

const material = () => page.getByLabel("Material", { exact: true });
// :visible because Next keeps the previous (Stock) page mounted but hidden after a client-side navigation.
const bodyRows = () => page.locator("tbody tr:visible");

async function expectOnuOnly() {
  await expect(material().locator("option:checked")).toHaveText("ONU-HG8145");
  await expect(bodyRows().filter({ hasText: "ONU-HG8145" })).not.toHaveCount(0);
  await expect(bodyRows().filter({ hasNotText: "ONU-HG8145" })).toHaveCount(0);
}

test("material filter survives a reload", async () => {
  await page.goto("/warehouse/movements");
  await material().selectOption({ label: "ONU-HG8145" });
  await expectOnuOnly();
  await page.reload();
  await expectOnuOnly();
});

test("incoming rows show +, outgoing rows show the minus sign", async () => {
  await expect(page.locator("td .text-success").first()).toHaveText(/^\+/);
  await expect(page.getByRole("cell").filter({ hasText: /^−/ }).first()).toBeVisible();
});

test("a Delivery source link opens that delivery", async () => {
  await material().selectOption({ label: "FDC-1C" });
  await page.getByRole("link", { name: "Delivery" }).first().click();
  await expect(page).toHaveURL(/\/warehouse\/deliveries\?open=/);
  // Seed: the one delivery, MRF-2026-0142.
  await expect(page.getByRole("dialog")).toContainText("MRF-2026-0142");
});

test("Stock row menu View movements lands on Movements filtered to ONU", async () => {
  await page.goto("/warehouse");
  await page.getByRole("button", { name: "Actions for ONU-HG8145" }).click();
  await page.getByRole("menuitem", { name: "View movements" }).click();
  await expect(page).toHaveURL(/\/warehouse\/movements\?materialId=/);
  await expectOnuOnly();
});
