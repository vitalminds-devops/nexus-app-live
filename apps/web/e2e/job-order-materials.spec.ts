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

const visible = (l: Locator) => l.filter({ visible: true });
const row = (p: Page, customer: string) => visible(p.locator("tbody tr")).filter({ hasText: customer });
const materials = (sheet: Locator) => sheet.locator("section").filter({ has: sheet.page().getByRole("heading", { name: "Materials", exact: true }) });

/** Picks a material in the dialog by its code (descriptions are seed data). */
async function addMaterial(dialog: Locator, code: string) {
  const option = dialog.getByLabel("Add material").locator("option", { hasText: code });
  await dialog.getByLabel("Add material").selectOption((await option.getAttribute("value"))!);
}

/** Opens a customer's job order sheet from the Usage tab. Seed: Lena's usage is reversed, so it shows only with Show reversed. */
async function openJo(p: Page, customer: string, reversed = false) {
  await p.goto("/warehouse/usage");
  if (reversed) await p.getByRole("checkbox", { name: "Show reversed" }).click();
  const jo = row(p, customer).getByRole("cell").nth(1).getByRole("button");
  const joNumber = (await jo.textContent())!.trim();
  await jo.click();
  return p.getByRole("dialog", { name: joNumber });
}

test("Maria's job order lists what her usage took", async () => {
  const sheet = await openJo(page, "Maria Dela Cruz");
  const section = materials(sheet);
  // Seed: Maria's usage installed HWTC5A3C1000 and took 2 connectors from Crew Alpha.
  await expect(section.getByRole("listitem").filter({ hasText: "ONU-HG8145" })).toContainText("HWTC5A3C1000");
  await expect(section.getByRole("listitem").filter({ hasText: "FC-SC-APC" }).locator(".tabular-nums")).toHaveText("2 pc");
  await expect(section.getByText(/^From Crew Alpha · encoded by Dina Cruz/)).toBeVisible();
  await expect(section.getByRole("button", { name: "Undo usage" })).toBeVisible();
  await expect(section.getByRole("button", { name: "Encode materials" })).toHaveCount(0);
  await page.keyboard.press("Escape");
});

test("encode Lena's materials from Crew Alpha", async () => {
  const sheet = await openJo(page, "Lena Bautista", true);
  const section = materials(sheet);
  await expect(section.getByText("No materials encoded yet.", { exact: true })).toBeVisible();
  await expect(section.getByText(/^Earlier usage undone by Dina Cruz, .+: Encoded on the wrong job order$/)).toBeVisible();
  await section.getByRole("button", { name: "Encode materials" }).click();

  const dialog = page.getByRole("dialog", { name: "Encode materials" });
  // The crew of the latest dispatch is preselected.
  await expect(dialog.getByLabel("Taken from")).toHaveValue(/.+/);
  await expect(dialog.getByLabel("Taken from").locator("option:checked")).toHaveText("Crew Alpha");
  const save = dialog.getByRole("button", { name: "Encode materials" });
  await expect(dialog.getByText("Add a material to save.", { exact: true })).toBeVisible();

  await addMaterial(dialog, "ONU-HG8145");
  const scan = dialog.getByLabel("Scan a ONU-HG8145 serial");
  // Maria's unit is installed: it is named and blocks saving.
  await scan.fill("HWTC5A3C1000");
  await scan.press("Enter");
  const maria = dialog.getByRole("listitem").filter({ hasText: "HWTC5A3C1000" });
  await expect(maria.getByText("Installed", { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();
  await maria.getByRole("button", { name: "Remove HWTC5A3C1000" }).click();

  // Seed: Lena's reversal put HWTC5A3C1002 back at Crew Alpha.
  await scan.fill("hwtc5a3c1002");
  await scan.press("Enter");
  await expect(dialog.getByRole("listitem").filter({ hasText: /hwtc5a3c1002/i }).getByText("Checking…")).toBeHidden();

  await addMaterial(dialog, "FC-SC-APC");
  await expect(dialog.getByText(/^Available: \d+ pc$/)).toBeVisible();
  await dialog.getByLabel(/^Quantity/).fill("3");

  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.locator("[data-sonner-toast]").getByText(/^Materials encoded for /)).toBeVisible();
  await expect(dialog).toBeHidden();

  await expect(section.getByRole("listitem").filter({ hasText: "ONU-HG8145" })).toContainText(/HWTC5A3C1002/i);
  await expect(section.getByRole("listitem").filter({ hasText: "FC-SC-APC" }).locator(".tabular-nums")).toHaveText("3 pc");
  await expect(section.getByText(/^From Crew Alpha · encoded by /)).toBeVisible();
});

test("undo from the job order reopens encoding", async () => {
  const sheet = page.getByRole("dialog").first();
  const section = materials(sheet);
  await section.getByRole("button", { name: "Undo usage" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Undo usage" });
  await dialog.getByLabel("Reason").fill("Scanned the wrong ONU");
  await dialog.getByRole("button", { name: "Undo usage" }).click();
  await expect(page.locator("[data-sonner-toast]").getByText("Usage undone. Items returned to Crew Alpha.", { exact: true })).toBeVisible();
  await expect(section.getByText("No materials encoded yet.", { exact: true })).toBeVisible();
  await expect(section.getByText(/: Scanned the wrong ONU$/)).toBeVisible();
  await expect(section.getByRole("heading", { name: "Materials", exact: true })).toBeFocused();
  await expect(section.getByRole("button", { name: "Encode materials" })).toBeVisible();
});

test("viewer sees the materials but cannot encode or undo", async () => {
  const sheet = await openJo(viewer, "Maria Dela Cruz");
  const section = materials(sheet);
  await expect(section.getByRole("listitem").filter({ hasText: "ONU-HG8145" })).toBeVisible();
  await expect(section.getByRole("button")).toHaveCount(0);
});
