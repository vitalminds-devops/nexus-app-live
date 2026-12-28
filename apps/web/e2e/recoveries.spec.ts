import { expect, test, type Locator, type Page } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn, warehouseTab } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

let page: Page;
let dispatch: Page;
let viewer: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  page = await signIn(browser, "inventory");
  dispatch = await signIn(browser, "dispatch");
  viewer = await signIn(browser, "viewer");
});

test.afterAll(async () => {
  for (const p of [page, dispatch, viewer]) await p?.context().close();
});

// Next keeps the previous page mounted but hidden after a client-side navigation.
const visible = (l: Locator) => l.filter({ visible: true });
const rows = (p: Page) => visible(p.locator("tbody tr"));

async function startRecovery(serialNo: string) {
  await page.getByRole("button", { name: "Record recovery" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Customer").fill("Maria");
  await dialog.getByRole("option", { name: /^Maria Dela Cruz/ }).click();
  await dialog.getByLabel("Serial number").fill(serialNo);
  return dialog;
}

test("record Maria's installed ONU into Main warehouse", async () => {
  await page.goto("/warehouse/recoveries");
  // Seed: Maria's usage installed HWTC5A3C1000.
  const dialog = await startRecovery("HWTC5A3C1000");
  await expect(dialog.getByText("Installed · ONU-HG8145", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/^Not (installed|found)/)).toHaveCount(0);
  await dialog.getByLabel("Receiving location").selectOption({ label: "Main warehouse" });
  await dialog.getByRole("button", { name: "Record recovery" }).click();
  await expect(dialog).toBeHidden();
  const maria = rows(page).filter({ hasText: "Maria Dela Cruz" });
  await expect(maria).toHaveCount(1);
  await expect(maria.getByRole("cell").nth(1)).toHaveText("HWTC5A3C1000");
  await expect(maria.getByRole("cell").nth(2)).toHaveText("Main warehouse");
});

test("the recovered serial is Terminated at Main warehouse", async () => {
  await warehouseTab(page, "Serials & reels").click();
  await visible(page.getByLabel("Search serial numbers")).fill("HWTC5A3C1000");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).getByRole("cell", { name: "Terminated", exact: true })).toBeVisible();
  await expect(rows(page).getByRole("cell", { name: "Main warehouse", exact: true })).toBeVisible();
});

test("a serial that is not installed is refused", async () => {
  await page.goto("/warehouse/recoveries");
  const dialog = await startRecovery("HWTC5A3C1000");
  await expect(dialog.getByText("Not installed (Terminated)", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Record recovery" })).toBeDisabled();
  // Seed: 1010 was delivered to Main warehouse and never moved.
  await dialog.getByLabel("Serial number").fill("HWTC5A3C1010");
  await expect(dialog.getByText("Not installed (Good)", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Record recovery" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});

test("Maria's usage can no longer be undone automatically", async () => {
  await page.goto("/warehouse/usage");
  await rows(page).filter({ hasText: "Maria Dela Cruz" }).getByRole("cell").first().getByRole("button").click();
  await page.locator("main aside").getByRole("button", { name: "Undo usage" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Undo usage" });
  await dialog.getByLabel("Reason").fill("Wrong customer");
  await dialog.getByRole("button", { name: "Undo usage" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("An installed serial has changed since; reverse by hand");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.reload();
  // Seed: Maria's and Jose's usages stay live.
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).filter({ hasText: "Maria Dela Cruz" })).toHaveCount(1);
});

test("dispatch has no Recoveries tab", async () => {
  await dispatch.goto("/warehouse");
  await expect(warehouseTab(dispatch, "Stock")).toBeVisible();
  await expect(warehouseTab(dispatch, "Recoveries")).toHaveCount(0);
});

test("viewer sees the list but cannot record", async () => {
  await viewer.goto("/warehouse/recoveries");
  await expect(rows(viewer).filter({ hasText: "HWTC5A3C1000" })).toHaveCount(1);
  await expect(viewer.getByRole("button", { name: "Record recovery" })).toHaveCount(0);
});
