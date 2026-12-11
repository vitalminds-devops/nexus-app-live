import { expect, test, type Page } from "@playwright/test";
import { resetAndSeed, signIn } from "./support";

test.beforeAll(resetAndSeed);

async function editTenant(page: Page, tenant: string) {
  await page.getByRole("button", { name: `Actions for ${tenant}` }).click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  return page.getByRole("dialog");
}

async function switchTenant(page: Page, current: string, next: string) {
  await page.getByRole("button", { name: current, exact: true }).click();
  await page.getByRole("menuitem", { name: next, exact: true }).click();
  await expect(page.getByRole("button", { name: next, exact: true })).toBeVisible();
}

test("tenant settings remain with the tenant after reload and tenant switches", async ({ browser }) => {
  const root = await signIn(browser, "root");
  const name = "Foundation MSP";
  const colour = "#163b54";
  const timezone = "Asia/Singapore";
  const province = "Cavite";
  try {
    await root.goto("/tenants");
    await root.getByRole("button", { name: "New tenant" }).click();
    const dialog = root.getByRole("dialog");
    await dialog.getByLabel("Name", { exact: true }).fill(name);
    await dialog.getByLabel("Slug").fill("foundation-msp");
    await dialog.getByRole("button", { name: "Create tenant" }).click();
    await expect(dialog).toBeHidden();

    await editTenant(root, name);
    await dialog.getByLabel("Timezone").selectOption(timezone);
    await dialog.getByLabel("Brand colour hex").fill(colour);
    await dialog.getByRole("checkbox", { name: province, exact: true }).check();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();
    await root.reload();

    await switchTenant(root, "Choose a tenant", name);
    await root.getByRole("link", { name: "Settings", exact: true }).click();
    await root.getByRole("tab", { name: "Tenant", exact: true }).click();
    const settings = root.getByRole("tabpanel", { name: "Tenant" });
    await expect(settings.getByLabel("Name", { exact: true })).toHaveValue(name);
    await expect(settings.getByLabel("Timezone")).toHaveValue(timezone);

    await switchTenant(root, name, "Demo MSP");
    await expect(settings.getByLabel("Name", { exact: true })).toHaveValue("Demo MSP");
    await expect(settings.getByLabel("Timezone")).toHaveValue("Asia/Manila");
    await expect(settings.getByLabel("Brand colour hex")).toHaveValue("");
    await expect(settings.getByRole("checkbox", { name: province, exact: true })).not.toBeChecked();

    await switchTenant(root, "Demo MSP", name);
    await expect(settings.getByLabel("Name", { exact: true })).toHaveValue(name);
    await expect(settings.getByLabel("Timezone")).toHaveValue(timezone);
    await expect(settings.getByLabel("Brand colour hex")).toHaveValue(colour);
    await expect(settings.getByRole("checkbox", { name: province, exact: true })).toBeChecked();
  } finally {
    await root.context().close();
  }
});
