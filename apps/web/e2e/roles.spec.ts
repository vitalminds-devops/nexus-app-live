import { expect, test, type Page } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn, warehouseTab } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

const ROUTES = ["/warehouse", "/warehouse/overview", "/warehouse/deliveries", "/warehouse/movements", "/warehouse/serials", "/warehouse/usage", "/warehouse/recoveries", "/warehouse/setup"];
const ACTION = /^(New delivery|New transfer|Adjust stock|Record recovery|Undo usage|New .+|Edit .+)$/;

const TABS = ["Setup", "Overview", "Stock", "Serials & reels", "Deliveries", "Transfers", "Movements", "Usage", "Recoveries"];

let viewer: Page, dispatch: Page, root: Page, sales: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  viewer = await signIn(browser, "viewer");
  dispatch = await signIn(browser, "dispatch");
  root = await signIn(browser, "root");
  sales = await signIn(browser, "sales");
});

test.afterAll(async () => {
  for (const page of [viewer, dispatch, root, sales]) await page?.context().close();
});

/** Opens each route the role has and checks no create/adjust control is offered (buttons, or links styled as buttons). */
async function expectNoActions(page: Page, routes: string[]) {
  for (const route of routes) {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(/^(Page not found|Access denied)$/);
    await expect(page.getByRole("main").getByRole("button", { name: ACTION })).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("link", { name: ACTION })).toHaveCount(0);
  }
}

test("viewer: every tab except Setup → Tools, no action buttons", async () => {
  await viewer.goto("/warehouse/setup");
  for (const tab of ["Materials", "Units", "Categories", "Locations"]) await expect(viewer.getByRole("tab", { name: tab })).toBeVisible();
  await expect(viewer.getByRole("tab", { name: "Tools" })).toHaveCount(0);
  await expectNoActions(viewer, ROUTES);
  await viewer.goto("/warehouse");
  await expect(viewer.getByRole("navigation", { name: "Warehouse" }).getByRole("link")).toHaveText(TABS);
});

test("dispatch: no Recoveries tab, Tool declarations to read, no warehouse action buttons", async () => {
  await dispatch.goto("/warehouse");
  await expect(warehouseTab(dispatch, "Stock")).toBeVisible();
  await expect(warehouseTab(dispatch, "Recoveries")).toHaveCount(0);
  await expect(dispatch.getByRole("navigation", { name: "Warehouse" }).getByRole("link")).toHaveText([...TABS.filter((t) => t !== "Recoveries"), "Tool declarations"]);
  // Undo usage is the one action dispatch has; usage.spec.ts covers it.
  await expectNoActions(dispatch, [...ROUTES.filter((r) => r !== "/warehouse/recoveries"), "/warehouse/tool-declarations"]);
  await dispatch.goto("/warehouse/recoveries");
  await expect(dispatch.getByRole("heading", { level: 1 })).toHaveText("Access denied");
  await dispatch.getByRole("link", { name: "Go to your start page" }).click();
  await expect(dispatch).toHaveURL(/\/dispatch$/);
});

test("root: pick a tenant, then Demo MSP's stock", async () => {
  await root.goto("/warehouse");
  await expect(root.getByText("Pick a tenant in the sidebar to see its warehouse.")).toBeVisible();
  await root.getByRole("button", { name: "Choose a tenant" }).click();
  await root.getByRole("menuitem", { name: "Demo MSP" }).click();
  await expect(root.getByRole("table").getByText("ONU-HG8145")).toBeVisible();
});

test("sales: /warehouse is not available", async () => {
  await sales.goto("/warehouse");
  await expect(sales.getByRole("heading", { name: "Access denied" })).toBeVisible();
});
