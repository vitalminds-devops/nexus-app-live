import { expect, test, type Page } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

let admin: Page, dispatch: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  admin = await signIn(browser, "admin");
  dispatch = await signIn(browser, "dispatch");
});

test.afterAll(async () => {
  for (const page of [admin, dispatch]) await page?.context().close();
});

const sidebarLink = (page: Page, name: string) => page.getByRole("link", { name, exact: true });

test("an admin lists the roles they can narrow, with only the modules each role has", async () => {
  await admin.goto("/settings");
  await admin.getByRole("tab", { name: "Role access" }).click();
  const roles = admin.getByRole("navigation", { name: "Roles" });
  // Administrators can't be restricted (0003), so they aren't listed.
  await expect(roles.getByRole("button", { name: /^Administrator/ })).toHaveCount(0);
  await roles.getByRole("button", { name: /^Dispatch/ }).click();
  await expect(admin.getByRole("switch", { name: /^Warehouse/ })).toBeChecked();
  await expect(admin.getByText("Read", { exact: true }).first()).toBeVisible();
  // Dispatch never has Collections in the matrix: nothing to switch off.
  await expect(admin.getByRole("switch", { name: /^Collections/ })).toHaveCount(0);
});

test("switching Warehouse off for Dispatch takes it away, switching it on gives it back", async () => {
  await admin.getByRole("switch", { name: /^Warehouse/ }).click();
  await expect(admin.getByText("Warehouse switched off for Dispatch")).toBeVisible();
  await expect(admin.getByRole("switch", { name: /^Warehouse/ })).not.toBeChecked();
  await expect(admin.getByRole("navigation", { name: "Roles" }).getByRole("button", { name: /^Dispatch/ })).toContainText("1 off");

  await dispatch.goto("/dispatch");
  await expect(dispatch.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(sidebarLink(dispatch, "Warehouse")).toHaveCount(0);
  await dispatch.goto("/warehouse");
  await expect(dispatch.getByText("This page does not exist, or your role cannot open it.")).toBeVisible();

  await admin.getByRole("switch", { name: /^Warehouse/ }).click();
  await expect(admin.getByRole("switch", { name: /^Warehouse/ })).toBeChecked();
  await dispatch.goto("/dispatch");
  await expect(sidebarLink(dispatch, "Warehouse")).toBeVisible();
});
