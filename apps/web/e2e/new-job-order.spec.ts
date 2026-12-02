import { expect, test, type Page } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

let dispatch: Page;
let admin: Page;
let sales: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  dispatch = await signIn(browser, "dispatch");
  admin = await signIn(browser, "admin");
  sales = await signIn(browser, "sales");
});

test.afterAll(async () => {
  for (const p of [dispatch, admin, sales]) await p?.context().close();
});

test("dispatch opens a repair for Maria from the Job orders page", async () => {
  await dispatch.goto("/job-orders");
  await dispatch.getByRole("button", { name: "New job order" }).click();

  const dialog = dispatch.getByRole("dialog", { name: "New job order" });
  const create = dialog.getByRole("button", { name: "Create job order" });
  await expect(create).toBeDisabled();
  // A close deal goes through Sales, so Activation is not offered.
  await expect(dialog.getByLabel("Type").locator("option", { hasText: "Activation" })).toHaveCount(0);

  await dialog.getByLabel("Customer").fill("Maria");
  await dialog.getByRole("button", { name: /^Maria Dela Cruz/ }).click();
  await expect(dialog.getByRole("button", { name: "Change" })).toBeVisible();
  await dialog.getByLabel("Type").selectOption({ label: "Repair" });
  // Another address needs a barangay; going back to the customer's clears that need.
  await dialog.getByLabel(/^Another address/).check();
  await create.click();
  await expect(dialog.getByText("Pick the province, city and barangay of the service address.")).toBeVisible();
  await dialog.getByLabel(/^The customer's address/).check();
  await dialog.getByLabel("Remarks for dispatch").fill("No internet since Monday; call the daughter first");
  await create.click();
  await expect(dialog).toBeHidden();

  // The new job order opens in its sheet, waiting for dispatch.
  const sheet = dispatch.getByRole("dialog").filter({ hasText: "Repair · Maria Dela Cruz" });
  await expect(sheet.getByText("For dispatch", { exact: true }).first()).toBeVisible();
  await expect(sheet.getByText("No internet since Monday; call the daughter first")).toBeVisible();
  const joNumber = (await sheet.getByRole("heading").first().textContent())!.trim();
  await expect(dispatch.getByText(`${joNumber} created, for dispatch`)).toBeVisible();
  await dispatch.keyboard.press("Escape");
  await expect(dispatch.locator("tbody tr").filter({ hasText: joNumber })).toBeVisible();
});

test("an admin opens a visit from Lena's customer panel", async () => {
  await admin.goto("/customers");
  await admin.locator("tbody tr").filter({ hasText: "Lena Bautista" }).click();
  await admin.getByRole("tab", { name: "Job orders" }).click();
  await admin.getByRole("button", { name: "New job order" }).click();

  const dialog = admin.getByRole("dialog", { name: "New job order" });
  // The customer is fixed: no search box.
  await expect(dialog.getByText("Lena Bautista", { exact: false })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Change" })).toHaveCount(0);
  await dialog.getByLabel("Type").selectOption({ label: "Visit" });
  await dialog.getByRole("button", { name: "Create job order" }).click();
  await expect(dialog).toBeHidden();
  await expect(admin.getByRole("dialog").filter({ hasText: "Visit · Lena Bautista" })).toBeVisible();
});

test("a sales agent can't open a dispatch job order", async () => {
  await sales.goto("/job-orders");
  await expect(sales.getByRole("heading", { name: "Job orders" })).toBeVisible();
  await expect(sales.getByRole("button", { name: "New job order" })).toHaveCount(0);
});
