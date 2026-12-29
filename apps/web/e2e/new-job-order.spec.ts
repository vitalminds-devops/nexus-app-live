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
  await dispatch.getByRole("link", { name: "New job order" }).click();
  await expect(dispatch.getByRole("navigation", { name: "breadcrumb" })).toContainText("New job order");

  const next = dispatch.getByRole("button", { name: "Continue" });
  // Nothing unlocks until the required fields are filled, and the page says what is missing.
  await expect(next).toBeDisabled();
  await expect(dispatch.getByText("Still needed: a customer, a type")).toBeVisible();
  await expect(dispatch.getByRole("tab", { name: "Service" })).toBeDisabled();
  // A close deal goes through Sales: Activation is offered only as an instant install.
  await expect(dispatch.locator("#jo-type").locator("option", { hasText: "Activation" })).toHaveText(["Activation (instant install)"]);

  await dispatch.getByLabel("Customer", { exact: true }).fill("Maria");
  await dispatch.getByRole("option", { name: /^Maria Dela Cruz/ }).click();
  await expect(dispatch.getByRole("button", { name: "Change", exact: true })).toBeVisible();
  await dispatch.locator("#jo-type").selectOption({ label: "Repair" });
  await expect(next).toBeEnabled();
  await next.click();

  // Another address needs a barangay; going back to the customer's clears that need.
  const alternate = dispatch.getByRole("radio", { name: /^Another address/ });
  await alternate.click();
  await expect(alternate).toBeChecked();
  await expect(next).toBeDisabled();
  await expect(dispatch.getByText("Still needed: the service address")).toBeVisible();
  const customerAddress = dispatch.getByRole("radio", { name: /^The customer's address/ });
  await customerAddress.click();
  await expect(customerAddress).toBeChecked();
  await expect(next).toBeEnabled();
  await next.click();

  await dispatch.getByLabel("Remarks for dispatch").fill("No internet since Monday; call the daughter first");
  await dispatch.getByRole("button", { name: "Create job order" }).click();
  await expect(dispatch).toHaveURL(/\/job-orders\/[0-9a-f-]{36}$/);

  // The new job order opens on its own page, waiting for dispatch.
  await expect(dispatch.getByText("For dispatch", { exact: true }).first()).toBeVisible();
  await expect(dispatch.getByText("No internet since Monday; call the daughter first")).toBeVisible();
  await expect(dispatch.getByText("Repair", { exact: false }).first()).toBeVisible();
  const joNumber = (await dispatch.getByRole("heading", { level: 1 }).textContent())!.trim();
  await expect(dispatch.getByText(`${joNumber} created, for dispatch`)).toBeVisible();
  await expect(dispatch.getByRole("button", { name: "Dispatch", exact: true })).toBeVisible();
  await dispatch.getByRole("navigation", { name: "breadcrumb" }).getByRole("link", { name: "Job orders" }).click();
  await expect(dispatch.locator("tbody tr").filter({ hasText: joNumber })).toBeVisible();
});

test("dispatch opens an instant install from Converge for Jose", async () => {
  await dispatch.goto("/job-orders/new");
  await dispatch.getByLabel("Customer", { exact: true }).fill("Jose");
  await dispatch.getByRole("option", { name: /^Jose Rizal/ }).click();
  await dispatch.getByLabel("Type", { exact: true }).selectOption({ label: "Activation (instant install)" });

  // Plan, sales source and installation type are required, as on a close deal (0002).
  const next = dispatch.getByRole("button", { name: "Continue" });
  await expect(next).toBeDisabled();
  await dispatch.getByLabel("Plan").selectOption({ label: "Fiber · Fiber 100" });
  await expect(dispatch.getByText("KYC documents for Fiber 100 · none required")).toBeVisible();
  await dispatch.getByLabel("Sales source").selectOption({ label: "Walk-in" });
  await expect(next).toBeDisabled();
  await dispatch.getByLabel("Installation type").fill("New installation");
  await expect(next).toBeEnabled();
  await next.click();

  await dispatch.getByLabel("Source", { exact: true }).selectOption({ label: "Converge (main office)" });
  await dispatch.getByLabel("Converge JO number (optional)").fill("CV-2026-0042");
  await next.click();
  await dispatch.getByRole("button", { name: "Create job order" }).click();

  await expect(dispatch).toHaveURL(/\/job-orders\/[0-9a-f-]{36}$/);
  const sheet = dispatch.getByRole("tabpanel", { name: "Overview" });
  await expect(dispatch.getByText("For dispatch", { exact: true }).first()).toBeVisible();
  await expect(sheet.getByText("Instant install", { exact: true })).toBeVisible();
  await expect(sheet.getByText("Converge (main office)", { exact: true })).toBeVisible();
  await expect(sheet.getByText("CV-2026-0042", { exact: true })).toBeVisible();
  await expect(sheet.getByText("Fiber · Fiber 100", { exact: true })).toBeVisible();
});

test("an admin opens a visit from Lena's customer page", async () => {
  await admin.goto("/customers");
  await admin.getByRole("row", { name: /Lena Bautista/ }).getByText("Lena Bautista").click();
  await admin.getByRole("link", { name: "New job order" }).click();

  // The customer is filled in and locked: no search box, no Change button.
  await expect(admin).toHaveURL(/\/job-orders\/new\?customerId=/);
  await expect(admin.getByText("Lena Bautista", { exact: false }).first()).toBeVisible();
  await expect(admin.getByRole("button", { name: "Change", exact: true })).toHaveCount(0);
  await admin.getByLabel("Type", { exact: true }).selectOption({ label: "Visit" });
  await admin.getByRole("button", { name: "Continue" }).click();
  await admin.getByRole("button", { name: "Continue" }).click();
  await admin.getByRole("button", { name: "Create job order" }).click();
  await expect(admin).toHaveURL(/\/job-orders\/[0-9a-f-]{36}$/);
  await expect(admin.getByText("Visit", { exact: true }).first()).toBeVisible();
});

test("dispatch opens an OSP job through the standard job-order flow", async () => {
  await dispatch.goto("/job-orders/new");
  await dispatch.getByLabel("Customer", { exact: true }).fill("Maria");
  await dispatch.getByRole("option", { name: /^Maria Dela Cruz/ }).click();
  await dispatch.getByLabel("Type", { exact: true }).selectOption({ label: "OSP" });
  await dispatch.getByRole("button", { name: "Continue" }).click();
  await dispatch.getByRole("button", { name: "Continue" }).click();
  await dispatch.getByRole("button", { name: "Create job order" }).click();
  await expect(dispatch.getByRole("heading", { name: /^OSP-\d{8}-\d{4}$/ })).toBeVisible();
  await expect(dispatch.getByText("For dispatch", { exact: true }).first()).toBeVisible();
});

test("a sales agent can't open a dispatch job order", async () => {
  await sales.goto("/job-orders");
  await expect(sales.getByRole("heading", { name: "Job orders" })).toBeVisible();
  await expect(sales.getByRole("link", { name: "New job order" })).toHaveCount(0);
});
