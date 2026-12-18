import { expect, test, type Page } from "@playwright/test";
import { buffer } from "node:stream/consumers";
import { API, WEB, captureFailures, resetAndSeed, signIn, warehouseTab } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

let tech: Page, inventory: Page, viewer: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  tech = await signIn(browser, "tech", { width: 375, height: 800 });
  inventory = await signIn(browser, "inventory");
  viewer = await signIn(browser, "viewer");
});

test.afterAll(async () => {
  for (const page of [tech, inventory, viewer]) await page?.context().close();
});

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489", "hex");
const SECOND_PNG = Buffer.concat([PNG, Buffer.from("second evidence")]);

test("a failed tools refresh disables the cached catalog", async () => {
  await tech.goto("/tools");
  const open = tech.getByRole("button", { name: "Declare tools" });
  const dialog = tech.getByRole("dialog", { name: "Declare tools" });
  const add = dialog.getByLabel("Add tool");
  const cleaver = add.getByRole("option", { name: "Fiber cleaver" });
  await open.click();
  await expect(cleaver).toHaveCount(1);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await tech.clock.setFixedTime(new Date(Date.now() + 31_000));
  const catalogUrl = API + "/tools";
  await tech.route(catalogUrl, (route) => route.fulfill({
    status: 503,
    headers: { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" },
    json: { message: "Tool catalog temporarily unavailable." },
  }));
  try {
    await open.click();
    await expect(dialog.getByRole("alert")).toContainText("Tool catalog temporarily unavailable.");
    await expect(cleaver).toHaveCount(1);
    await expect(add).toBeDisabled();
  } finally {
    await tech.unroute(catalogUrl);
    await tech.clock.setFixedTime(new Date());
    await tech.reload();
  }
});

test("a technician declares a cleaver with one missing", async () => {
  await tech.goto("/tools");
  await tech.getByRole("button", { name: "Declare tools" }).click();
  const dialog = tech.getByRole("dialog", { name: "Declare tools" });
  await dialog.getByLabel("Category").selectOption({ label: "OSP" });
  await dialog.getByLabel("Add tool").selectOption({ label: "Fiber cleaver" });
  const cleaver = dialog.getByRole("group", { name: "Fiber cleaver" });
  await cleaver.getByLabel("Good").fill("2");
  await cleaver.getByLabel("Missing").fill("1");
  const submit = dialog.getByRole("button", { name: "Declare", exact: true });
  await expect(submit).toBeDisabled();
  await expect(dialog.getByText("Add at least one photo or PDF.")).toBeVisible();
  await dialog.getByLabel("Evidence files").setInputFiles([
    { name: "cleaver.png", mimeType: "image/png", buffer: PNG },
    { name: "cleaver-second.png", mimeType: "image/png", buffer: SECOND_PNG },
  ]);
  await submit.click();
  await expect(dialog).toBeHidden();
});

test("inventory staff see it under Warehouse → Tool declarations, filter by technician, open the evidence", async () => {
  await inventory.goto("/warehouse");
  await warehouseTab(inventory, "Tool declarations").click();
  await expect(inventory.getByRole("heading", { level: 1 })).toHaveText("Tool declarations");

  const row = inventory.getByRole("row").filter({ hasText: "Teo Ramos" });
  await expect(row).toContainText("OSP");
  await expect(row).toContainText("1 tool");
  await expect(row).toContainText("1 missing");

  await inventory.getByLabel("Technician").selectOption({ label: "Teo Ramos" });
  await expect(inventory).toHaveURL(/technicianId=/);
  await expect(row).toBeVisible();

  await row.getByRole("button").first().click();
  const panel = inventory.getByRole("complementary").filter({ has: inventory.getByRole("heading", { name: "Tools", exact: true }) });
  await expect(panel).toContainText("Fiber cleaver");
  await expect(panel).toContainText("Good 2 · Defective 0 · Missing 1 · Returned 0");
  for (const [name, bytes] of [["cleaver.png", PNG], ["cleaver-second.png", SECOND_PNG]] as const) {
    const downloading = inventory.waitForEvent("download");
    await panel.getByRole("button", { name: `Download ${name}` }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe(name);
    expect(await buffer(await download.createReadStream())).toEqual(bytes);
  }
  // Staff only read declarations: withdrawing stays with the technician.
  await expect(panel.getByRole("button", { name: "Withdraw" })).toHaveCount(0);
});

test("viewer: no Tool declarations tab and direct access is denied", async () => {
  await viewer.goto("/warehouse");
  await expect(warehouseTab(viewer, "Stock")).toBeVisible();
  await expect(warehouseTab(viewer, "Tool declarations")).toHaveCount(0);
  await viewer.goto("/warehouse/tool-declarations");
  await expect(viewer.getByRole("heading", { level: 1 })).toHaveText("Access denied");
});
