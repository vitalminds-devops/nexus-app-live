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
  // A close deal goes through Sales: Activation is offered only as an instant install.
  await expect(dialog.getByLabel("Type").locator("option", { hasText: "Activation" })).toHaveText(["Activation (instant install)"]);

  await dialog.getByLabel("Customer", { exact: true }).fill("Maria");
  await dialog.getByRole("option", { name: /^Maria Dela Cruz/ }).click();
  await expect(dialog.getByRole("button", { name: "Change" })).toBeVisible();
  await dialog.getByLabel("Type").selectOption({ label: "Repair" });
  // Another address needs a barangay; going back to the customer's clears that need.
  const alternate = dialog.getByRole("radio", { name: /^Another address/ });
  await alternate.click();
  await expect(alternate).toBeChecked();
  await create.click();
  await expect(dialog.getByText("Pick the province, city and barangay of the service address.")).toBeVisible();
  const customerAddress = dialog.getByRole("radio", { name: /^The customer's address/ });
  await customerAddress.click();
  await expect(customerAddress).toBeChecked();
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

test("dispatch opens an instant install from Converge for Jose", async () => {
  await dispatch.goto("/job-orders");
  await dispatch.getByRole("button", { name: "New job order" }).click();
  const dialog = dispatch.getByRole("dialog", { name: "New job order" });
  await dialog.getByLabel("Customer", { exact: true }).fill("Jose");
  await dialog.getByRole("option", { name: /^Jose Rizal/ }).click();
  await dialog.getByLabel("Type").selectOption({ label: "Activation (instant install)" });

  // Plan, sales source and installation type are required, as on a close deal (0002).
  const create = dialog.getByRole("button", { name: "Create job order" });
  await create.click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Plan").selectOption({ label: "Fiber · Fiber 100" });
  await expect(dialog.getByText("KYC documents for Fiber 100 · none required")).toBeVisible();
  await dialog.getByLabel("Sales source").selectOption({ label: "Walk-in" });
  await dialog.getByLabel("Installation type").fill("New installation");
  await dialog.getByLabel("Source", { exact: true }).selectOption({ label: "Converge (main office)" });
  await dialog.getByLabel("Converge JO number (optional)").fill("CV-2026-0042");
  await create.click();
  await expect(dialog).toBeHidden();

  const sheet = dispatch.getByRole("dialog").filter({ hasText: "Activation · Jose Rizal" });
  await expect(sheet.getByText("For dispatch", { exact: true }).first()).toBeVisible();
  await expect(sheet.getByText("Instant install", { exact: true })).toBeVisible();
  await expect(sheet.getByText("Converge (main office)", { exact: true })).toBeVisible();
  await expect(sheet.getByText("CV-2026-0042", { exact: true })).toBeVisible();
  await expect(sheet.getByText("Fiber · Fiber 100", { exact: true })).toBeVisible();
  await dispatch.keyboard.press("Escape");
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

test("dispatch opens an OSP job through the standard job-order flow", async () => {
  await dispatch.goto("/job-orders");
  await dispatch.getByRole("button", { name: "New job order" }).click();
  const dialog = dispatch.getByRole("dialog", { name: "New job order" });
  await dialog.getByLabel("Customer", { exact: true }).fill("Maria");
  await dialog.getByRole("option", { name: /^Maria Dela Cruz/ }).click();
  await dialog.getByLabel("Type").selectOption({ label: "OSP" });
  await dialog.getByRole("button", { name: "Create job order" }).click();
  const sheet = dispatch.getByRole("dialog").filter({ hasText: "OSP · Maria Dela Cruz" });
  await expect(sheet.getByRole("heading", { name: /^OSP-\d{8}-\d{4}$/ })).toBeVisible();
  await expect(sheet.getByText("For dispatch", { exact: true }).first()).toBeVisible();
  await dispatch.keyboard.press("Escape");
});

test("a sales agent can't open a dispatch job order", async () => {
  await sales.goto("/job-orders");
  await expect(sales.getByRole("heading", { name: "Job orders" })).toBeVisible();
  await expect(sales.getByRole("button", { name: "New job order" })).toHaveCount(0);
});
