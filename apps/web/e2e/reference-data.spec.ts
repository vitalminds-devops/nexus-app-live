import { expect, test, type Page } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

let admin: Page, root: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  admin = await signIn(browser, "admin");
  root = await signIn(browser, "root");
});

test.afterAll(async () => {
  for (const page of [admin, root]) await page?.context().close();
});

const lists = (p: Page) => p.getByRole("navigation", { name: "Reference lists" });
const row = (p: Page, text: string) => p.locator("tbody tr").filter({ hasText: text });

test("an admin adds a plan that needs an ID, then changes its points", async () => {
  await admin.goto("/settings");
  await admin.getByRole("tab", { name: "Reference data" }).click();
  await lists(admin).getByRole("button", { name: "Plans" }).click();
  // Seed: Fiber 100, no KYC.
  await expect(row(admin, "Fiber 100")).toContainText("None");

  await admin.getByRole("button", { name: "New plan" }).click();
  const dialog = admin.getByRole("dialog", { name: "New plan" });
  await dialog.getByLabel("Family").fill("Fiber");
  await dialog.getByLabel("Name").fill("Fiber 300");
  await dialog.getByLabel("ID (front)").check();
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden();
  await expect(row(admin, "Fiber 300")).toContainText("ID (front)");

  await row(admin, "Fiber 300").getByRole("button", { name: "Edit Fiber" }).click();
  const edit = admin.getByRole("dialog", { name: "Edit plan" });
  await edit.getByLabel("Points").fill("x");
  await expect(edit.getByText("Enter a whole number, 0 or more.")).toBeVisible();
  await expect(edit.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await edit.getByLabel("Points").fill("3");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(edit).toBeHidden();
  // Columns: family, name, points, KYC.
  await expect(row(admin, "Fiber 300").getByRole("cell").nth(2)).toHaveText("3");
});

test("an action that opens a job order, allowed on a concern", async () => {
  await lists(admin).getByRole("button", { name: "Actions" }).click();
  await admin.getByRole("button", { name: "New action" }).click();
  const action = admin.getByRole("dialog", { name: "New action" });
  await action.getByLabel("Name").fill("Schedule a technician");
  await action.getByLabel("Opens a job order (status For JO)").check();
  await action.getByRole("button", { name: "Create" }).click();
  await expect(row(admin, "Schedule a technician")).toContainText("Yes");

  await lists(admin).getByRole("button", { name: "Concerns" }).click();
  await admin.getByRole("button", { name: "New concern" }).click();
  const concern = admin.getByRole("dialog", { name: "New concern" });
  await concern.getByLabel("Name").fill("No internet");
  await concern.getByRole("group", { name: "Actions allowed, technical" }).getByLabel("Schedule a technician").check();
  await concern.getByRole("button", { name: "Create" }).click();
  await expect(concern).toBeHidden();
  // One technical action allowed; non-technical left open to any action.
  await expect(row(admin, "No internet").getByRole("cell").nth(1)).toHaveText("1");
  await expect(row(admin, "No internet").getByRole("cell").nth(2)).toHaveText("Any");
});

test("a deactivated sales team leaves the list until Show inactive", async () => {
  await lists(admin).getByRole("button", { name: "Sales teams" }).click();
  await admin.getByRole("button", { name: "New sales team" }).click();
  const dialog = admin.getByRole("dialog", { name: "New sales team" });
  await dialog.getByLabel("Name").fill("North team");
  await dialog.getByRole("button", { name: "Create" }).click();
  await row(admin, "North team").getByRole("button", { name: "Edit North team" }).click();
  const edit = admin.getByRole("dialog", { name: "Edit sales team" });
  await edit.getByLabel("Active").uncheck();
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(row(admin, "North team")).toHaveCount(0);
  await admin.getByLabel("Show inactive").check();
  await expect(row(admin, "North team")).toContainText("Inactive");
});

test("a super admin picks a tenant before editing its lists", async () => {
  await root.goto("/settings");
  await root.getByRole("tab", { name: "Reference data" }).click();
  await expect(root.getByText("Pick a tenant in the sidebar to edit its reference data.")).toBeVisible();
  await root.getByRole("button", { name: "Choose a tenant" }).click();
  await root.getByRole("menuitem", { name: "Demo MSP" }).click();
  await lists(root).getByRole("button", { name: "Plans" }).click();
  await expect(row(root, "Fiber 100")).toBeVisible();
});
