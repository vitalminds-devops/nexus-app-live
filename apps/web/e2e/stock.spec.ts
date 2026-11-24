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

const panel = () => page.locator("main aside");

test("KPI cards: ONU 25 in warehouses, 3 with crews", async () => {
  await page.goto("/warehouse");
  // Seed: 30 delivered, 5 transferred to Crew Alpha, 2 installed by usages (1002 was reversed back to Crew Alpha).
  const figure = (label: string) => page.locator('[data-slot="card"]', { hasText: label }).locator(".tabular-nums");
  await expect(figure("In warehouses")).toHaveText(/^25\s*pc$/);
  await expect(figure("With crews")).toHaveText(/^3\s*pc$/);
});

test("click ONU-HG8145: balances, latest movements, serial counts", async () => {
  await page.getByRole("button", { name: "ONU-HG8145" }).click();
  await expect(panel().getByText("Balances by location")).toBeVisible();
  // Balances: ONU 25 at Main warehouse, 3 at Crew Alpha (see the KPI test).
  const balance = (location: string) => panel().locator("dl > div").filter({ has: page.locator("dt", { hasText: location }) }).locator("dd");
  await expect(balance("Main warehouse")).toHaveText(/^25\s*pc$/);
  await expect(balance("Crew Alpha")).toHaveText(/^3\s*pc$/);
  await expect(panel().getByText("Latest movements")).toBeVisible();
  await expect(panel().getByRole("listitem").first()).toBeVisible();
  // Seed: usages installed HWTC5A3C1000 and 1001; none defective or pulled out.
  await expect(panel().locator("dl > div").filter({ has: page.locator("dt", { hasText: /^Installed$/ }) }).locator("dd")).toHaveText("2");
  await expect(panel().locator("dl > div").filter({ has: page.locator("dt", { hasText: /^Defective$/ }) }).locator("dd")).toHaveText("0");
  await expect(panel().locator("dl > div").filter({ has: page.locator("dt", { hasText: /^Pulled out$/ }) }).locator("dd")).toHaveText("0");
});

test("Adjust stock: FC-SC-APC at Main warehouse -1 reads 479", async () => {
  await page.getByRole("button", { name: "Adjust stock" }).click();
  const dialog = page.getByRole("dialog");
  const value = await dialog.getByRole("option", { name: /^FC-SC-APC/ }).getAttribute("value");
  await dialog.getByLabel("Material").selectOption(value!);
  await dialog.getByLabel("Location").selectOption({ label: "Main warehouse" });
  await dialog.getByLabel(/^Change/).fill("-1");
  await dialog.getByLabel("Reason").fill("Count correction");
  await dialog.getByRole("button", { name: "Adjust stock" }).click();
  await dialog.getByRole("button", { name: "Confirm adjustment" }).click();
  await expect(dialog).toBeHidden();
  // Seed: 500 delivered, 20 transferred to Crew Alpha: 480 at Main warehouse; the adjustment makes 479.
  await expect(page.getByRole("row", { name: /FC-SC-APC/ }).getByRole("cell").nth(2)).toContainText("479");
});
