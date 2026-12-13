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

async function create(tab: string, noun: string, fill: () => Promise<void>) {
  await page.getByRole("tab", { name: tab }).click();
  await page.getByRole("button", { name: `New ${noun}` }).click();
  await fill();
  await dialog().getByRole("button", { name: "Create" }).click();
  await expect(dialog()).toBeHidden();
}

test("create unit, category, location and material; Stock lists the material with zeros", async () => {
  await page.goto("/warehouse/setup");
  await create("Units", "unit", () => dialog().getByLabel("Name").fill("box"));
  await create("Categories", "category", () => dialog().getByLabel("Name").fill("Test kit"));
  await create("Locations", "location", async () => {
    await dialog().getByLabel("Name").fill("Branch store");
    await dialog().getByLabel("Type").selectOption({ label: "Warehouse" });
  });
  await create("Materials", "material", async () => {
    await dialog().getByLabel("Code").fill("TST-1");
    await dialog().getByLabel("Description").fill("Test item");
    await dialog().getByLabel("Kind").selectOption({ label: "Bulk" });
    await dialog().getByLabel("Unit").selectOption({ label: "box" });
    await dialog().getByLabel("Category").selectOption({ label: "Test kit" });
  });
  await page.goto("/warehouse");
  const row = page.getByRole("row", { name: /TST-1/ });
  await expect(row.getByRole("cell").nth(2)).toContainText(/^0/);
  await expect(row.getByRole("cell").nth(3)).toContainText(/^0/);
});

test("deactivated material leaves Stock and the transfer picker, and returns under Show inactive", async () => {
  await page.goto("/warehouse/setup");
  await page.getByRole("button", { name: "Edit TST-1" }).click();
  await dialog().getByRole("checkbox", { name: "Active", exact: true }).uncheck();
  await dialog().getByRole("button", { name: "Save changes" }).click();
  await expect(dialog()).toBeHidden();
  await expect(page.getByRole("row", { name: /TST-1/ })).toHaveCount(0);

  await page.goto("/warehouse");
  await expect(page.getByRole("row", { name: /FC-SC-APC/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /TST-1/ })).toHaveCount(0);

  await page.goto("/warehouse/transfers/new");
  const options = page.getByLabel("Add material").getByRole("option");
  await expect(options.filter({ hasText: "FC-SC-APC" })).toHaveCount(1);
  await expect(options.filter({ hasText: "TST-1" })).toHaveCount(0);

  await page.goto("/warehouse/setup");
  await page.getByRole("checkbox", { name: "Show inactive" }).check();
  await expect(page.getByRole("row", { name: /TST-1/ })).toContainText("Inactive");
});

test("duplicate unit shows the API's message", async () => {
  await page.goto("/warehouse/setup");
  await page.getByRole("tab", { name: "Units" }).click();
  await page.getByRole("button", { name: "New unit" }).click();
  await dialog().getByLabel("Name").fill("pc");
  await dialog().getByRole("button", { name: "Create" }).click();
  await expect(dialog().getByRole("alert")).toHaveText("The name or code is already in use");
});
