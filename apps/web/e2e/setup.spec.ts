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

const dialog = () => page.getByRole("dialog");

async function choose(label: string, option: string) {
  await dialog().getByLabel(label).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function create(tab: string, noun: string, fill: () => Promise<void>) {
  await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
  await page.getByRole("button", { name: `New ${noun}` }).click();
  await fill();
  await dialog().getByRole("button", { name: "Create" }).click();
  await expect(dialog()).toBeHidden();
}

test("the tabs carry counts and the page counts the open tab", async () => {
  await page.goto("/warehouse/setup");
  for (const t of ["Materials", "Units", "Categories", "Locations"]) await expect(page.getByRole("tab", { name: new RegExp(`^${t}\\s*\\d+$`) })).toBeVisible();
  await expect(page.getByText(/^\d+ materials?$/)).toBeVisible();
});

test("Save stays grey until the required fields are valid", async () => {
  await page.getByRole("tab", { name: /^Units/ }).click();
  await page.getByRole("button", { name: "New unit" }).click();
  const save = dialog().getByRole("button", { name: "Create" });
  await expect(save).toHaveAttribute("aria-disabled", "true");
  // Playwright treats aria-disabled as not actionable, so force the click: it must do nothing.
  await save.click({ force: true });
  await expect(dialog()).toBeVisible();
  await dialog().getByLabel("Name").fill("crate");
  await expect(save).not.toHaveAttribute("aria-disabled", "true");
  await dialog().getByRole("button", { name: "Cancel" }).click();
  await expect(dialog()).toBeHidden();
});

test("create unit, category, location and material; Stock lists the material with zeros", async () => {
  await page.goto("/warehouse/setup");
  await create("Units", "unit", () => dialog().getByLabel("Name").fill("box"));
  await create("Categories", "category", () => dialog().getByLabel("Name").fill("Test kit"));
  await create("Locations", "location", async () => {
    await dialog().getByLabel("Name").fill("Branch store");
    await choose("Type", "Warehouse");
  });
  await create("Materials", "material", async () => {
    await dialog().getByLabel("Code").fill("TST-1");
    await dialog().getByLabel("Description").fill("Test item");
    await choose("Kind", "Bulk");
    await choose("Unit", "box");
    await choose("Category", "Test kit");
  });
  await page.goto("/warehouse");
  const row = page.getByRole("row", { name: /TST-1/ });
  await expect(row.getByRole("cell").nth(2)).toContainText(/^0/);
  await expect(row.getByRole("cell").nth(3)).toContainText(/^0/);
});

test("Edit locks the fields chosen at creation", async () => {
  await page.goto("/warehouse/setup");
  await page.getByRole("button", { name: "Edit TST-1" }).click();
  await expect(dialog().getByLabel("Kind")).toBeDisabled();
  await expect(dialog().getByText("Locked after creation.")).toBeVisible();
  await expect(dialog().getByLabel("Code")).toBeEnabled();
  await dialog().getByRole("button", { name: "Cancel" }).click();
});

test("a deactivated material leaves Stock and the transfer picker; Status facet and Reactivate bring it back", async () => {
  await page.goto("/warehouse/setup");
  const row = page.getByRole("row", { name: /TST-1/ });
  await row.getByRole("button", { name: "Actions for TST-1" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Deactivate"]);
  await page.getByRole("menuitem", { name: "Deactivate" }).click();
  // No "Show inactive" checkbox any more: inactive rows stay listed with their own glyph.
  await expect(row).toContainText("Inactive");

  await page.goto("/warehouse");
  await expect(page.getByRole("row", { name: /FC-SC-APC/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /TST-1/ })).toHaveCount(0);

  await page.goto("/warehouse/transfers/new");
  const options = page.getByLabel("Add material").getByRole("option");
  await expect(options.filter({ hasText: "FC-SC-APC" })).toHaveCount(1);
  await expect(options.filter({ hasText: "TST-1" })).toHaveCount(0);

  await page.goto("/warehouse/setup");
  await page.getByRole("button", { name: "Status", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "Active", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("row", { name: /TST-1/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Status: Active" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Inactive", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(row).toContainText("Inactive");
  await row.getByRole("button", { name: "Actions for TST-1" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Reactivate"]);
  await page.getByRole("menuitem", { name: "Reactivate" }).click();
  await expect(page.getByRole("row", { name: /TST-1/ })).toHaveCount(0);
});

test("duplicate unit shows the API's message", async () => {
  await page.goto("/warehouse/setup");
  await page.getByRole("tab", { name: /^Units/ }).click();
  await page.getByRole("button", { name: "New unit" }).click();
  await dialog().getByLabel("Name").fill("pc");
  await dialog().getByRole("button", { name: "Create" }).click();
  await expect(dialog().getByRole("alert")).toHaveText("The name or code is already in use");
});
