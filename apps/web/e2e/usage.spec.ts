import { expect, test, type Locator, type Page } from "@playwright/test";
import { API, PASSWORD, captureFailures, resetAndSeed, signIn, warehouseTab } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

let page: Page;
let dispatch: Page;
let viewer: Page;
let phone: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  page = await signIn(browser, "inventory");
  dispatch = await signIn(browser, "dispatch");
  viewer = await signIn(browser, "viewer");
  phone = await signIn(browser, "inventory", { width: 375, height: 800 });
});

test.afterAll(async () => {
  for (const p of [page, dispatch, viewer, phone]) await p?.context().close();
});

// Next keeps the previous page mounted but hidden after a client-side navigation.
const visible = (l: Locator) => l.filter({ visible: true });
const rows = (p: Page) => visible(p.locator("tbody tr"));
const row = (p: Page, customer: string) => rows(p).filter({ hasText: customer });
/** Opens a usage's side panel by its date button (the first cell). */
const openPanel = (p: Page, customer: string) => row(p, customer).getByRole("cell").first().getByRole("button").click();
const panel = (p: Page) => p.locator("main aside");

test("tabs in order, two live usages", async () => {
  await page.goto("/warehouse/usage");
  await expect(page.getByRole("navigation", { name: "Warehouse" }).getByRole("link")).toHaveText(["Setup", "Overview", "Stock", "Serials & reels", "Deliveries", "Transfers", "Movements", "Usage", "Recoveries", "Tool declarations"]);
  // Seed: usages for Maria and Jose are live (Lena's is reversed and hidden), all encoded by Dina Cruz for Crew Alpha.
  await expect(rows(page)).toHaveCount(2);
  for (const [customer, account] of [
    ["Maria Dela Cruz", "ACC-DEMO-1001"],
    ["Jose Rizal", "ACC-DEMO-1002"],
  ]) {
    const r = row(page, customer);
    await expect(r).toContainText("Repair");
    await expect(r).toContainText(account);
    await expect(r).toContainText("Crew Alpha");
    // Seed: each usage is the ONU plus 2 connectors.
    await expect(r.getByRole("cell").nth(4)).toHaveText("2 materials · 1 serial");
    await expect(r).toContainText("Dina Cruz");
  }
});

test("material and serial search narrow to Maria and survive a reload", async () => {
  await page.getByRole("main").getByLabel("Material").selectOption({ label: "FC-SC-APC" });
  await page.getByLabel("Search by JO number or serial number").fill("hwtc5a3c1000");
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole("columnheader", { name: "FC-SC-APC" })).toBeVisible();
  // Seed: Maria's usage took 2 connectors; the FC-SC-APC column follows Used.
  await expect(row(page, "Maria Dela Cruz").getByRole("cell").nth(5)).toHaveText("2 pc");

  await page.reload();
  await expect(page.getByRole("main").getByLabel("Material")).toHaveValue(/.+/);
  await expect(page.getByLabel("Search by JO number or serial number")).toHaveValue("hwtc5a3c1000");
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, "Maria Dela Cruz").getByRole("cell").nth(5)).toHaveText("2 pc");

  await page.getByRole("main").getByLabel("Material").selectOption({ label: "All materials" });
  await page.getByLabel("Search by JO number or serial number").fill("");
  await expect(rows(page)).toHaveCount(2);
});

test("a JO number opens the job order in place", async () => {
  const jo = row(page, "Maria Dela Cruz").getByRole("cell").nth(1).getByRole("button");
  const joNumber = (await jo.textContent())!.trim();
  await jo.click();
  await expect(page.getByRole("dialog", { name: joNumber })).toBeVisible();
  await expect(page).toHaveURL(/\/warehouse\/usage$/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("Jose's panel lists his lines", async () => {
  await openPanel(page, "Jose Rizal");
  const line = (code: string) => panel(page).getByRole("listitem").filter({ hasText: code });
  // Seed: Jose's usage installed HWTC5A3C1001 and took 2 connectors.
  await expect(line("ONU-HG8145").getByText("HWTC5A3C1001", { exact: true })).toBeVisible();
  await expect(line("ONU-HG8145").locator(".tabular-nums")).toHaveText("1 pc");
  await expect(line("FC-SC-APC").locator(".tabular-nums")).toHaveText("2 pc");
  await expect(panel(page).locator("dl > div").filter({ hasText: "Encoded by" }).locator("dd")).toContainText("Dina Cruz");
});

test("Show reversed: Lena's reversed usage, no Undo", async () => {
  await page.getByRole("checkbox", { name: "Show reversed" }).click();
  const lena = row(page, "Lena Bautista");
  await expect(lena.getByRole("cell").last()).toHaveText("Reversed");
  await openPanel(page, "Lena Bautista");
  // Seed: dispatch reversed Lena's usage with this reason.
  await expect(panel(page).getByText(/^Reversed by/)).toHaveText(/^Reversed by Dina Cruz on .+: Encoded on the wrong job order$/);
  await expect(panel(page).getByRole("button", { name: "Undo usage" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Show reversed" }).click();
  await expect(rows(page)).toHaveCount(2);
});

test("Undo Jose's usage needs a reason, then reverses it", async () => {
  await openPanel(page, "Jose Rizal");
  const trigger = panel(page).getByRole("button", { name: "Undo usage" });
  await trigger.click();
  const dialog = page.getByRole("alertdialog", { name: "Undo usage" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  const statement = dialog.getByText(/^Return 2 materials to Crew Alpha and reopen .+ for encoding\?$/);
  await expect(statement).toBeFocused();
  const confirm = dialog.getByRole("button", { name: "Undo usage" });
  await expect(confirm).toBeDisabled();
  await expect(dialog.getByText("A reason is required.", { exact: true })).toBeVisible();
  await dialog.getByLabel("Reason").fill("Wrong customer");
  await expect(dialog.getByText("A reason is required.", { exact: true })).toBeHidden();
  await confirm.click();
  await expect(page.locator("[data-sonner-toast]").getByText("Usage undone. Items returned to Crew Alpha.", { exact: true })).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(panel(page).getByText("Reversed", { exact: true })).toBeVisible();
  await expect(panel(page).getByRole("heading", { level: 2 }).first()).toBeFocused();
  await expect(panel(page).getByText(/^Reversed by/)).toHaveText(/^Reversed by Ivy Reyes on .+: Wrong customer$/);
});

test("the undone serial is back at Crew Alpha", async () => {
  await warehouseTab(page, "Serials & reels").click();
  await visible(page.getByLabel("Search serial numbers")).fill("HWTC5A3C1001");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).getByRole("cell", { name: "Good", exact: true })).toBeVisible();
  await expect(rows(page).getByRole("cell", { name: "Crew Alpha", exact: true })).toBeVisible();
});

test("dispatch can undo Maria's usage", async () => {
  await dispatch.goto("/warehouse/usage");
  await openPanel(dispatch, "Maria Dela Cruz");
  await expect(panel(dispatch).getByRole("button", { name: "Undo usage" })).toBeVisible();
});

test("viewer sees Usage but no Undo", async () => {
  await viewer.goto("/warehouse/usage");
  await expect(warehouseTab(viewer, "Usage")).toBeVisible();
  await openPanel(viewer, "Maria Dela Cruz");
  await expect(panel(viewer).getByText("Lines", { exact: true })).toBeVisible();
  await expect(panel(viewer).getByRole("button", { name: "Undo usage" })).toHaveCount(0);
});

test("375 px: core columns only, full-width panel with its own Close", async () => {
  // reversed=1 renders the Status column so its hiding can be checked.
  await phone.goto("/warehouse/usage?reversed=1");
  await expect(row(phone, "Maria Dela Cruz")).toBeVisible();
  for (const name of ["Date", "Job order", "Customer", "Used"]) await expect(phone.getByRole("columnheader", { name, exact: true })).toBeVisible();
  for (const name of ["Crew", "Encoded by", "Status"]) await expect(phone.getByRole("columnheader", { name, exact: true })).toBeHidden();
  await openPanel(phone, "Maria Dela Cruz");
  const sheet = phone.getByRole("dialog", { name: "Usage" });
  await expect(sheet.getByRole("button", { name: "Close" })).toBeVisible();
  expect((await sheet.boundingBox())?.width).toBeCloseTo(375, 0);
});

test("inventory can undo a swap and then undo the original installation", async ({ request }) => {
  const login = await request.post(`${API}/auth/login`, { data: { login: "dispatch", password: PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = await login.json();
  const call = async (method: "GET" | "POST", path: string, data?: object) => {
    const response = await request.fetch(`${API}${path}`, { method, data, headers: { Authorization: `Bearer ${accessToken}` } });
    expect(response.ok(), `${method} ${path}`).toBeTruthy();
    return response.json();
  };
  const originalNo = "HWTC5A3C1000";
  const replacementNo = "HWTC5A3C1002";
  const [original] = await call("GET", `/serials?serialNo=${originalNo}`);
  const [replacement] = await call("GET", `/serials?serialNo=${replacementNo}`);
  const crews = await call("GET", "/crews");
  const crew = crews.find((crew: { name: string }) => crew.name === "Crew Alpha");
  const installation = await call("GET", `/job-orders/${original.jobOrderId}`);
  const swap = await call("POST", "/job-orders", { type: "REPAIR", customerId: original.customerId });
  const dispatched = await call("POST", `/job-orders/${swap.id}/transitions`, { to: "DISPATCHED", crewId: crew.id });
  await call("POST", `/job-orders/${swap.id}/transitions`, { to: "RESOLVED", accountNumber: "ACC-DEMO-1001", expectedDispatchId: dispatched.openDispatchId });
  await call("POST", `/job-orders/${swap.id}/usage`, {
    items: [{ materialId: replacement.materialId, serialId: replacement.id, oldSerialId: original.id }],
  });

  await page.goto("/warehouse/usage?reversed=1");
  for (const order of [swap, installation]) {
    const usage = rows(page).filter({ has: page.getByRole("button", { name: order.joNumber, exact: true }) });
    await usage.getByRole("cell").first().getByRole("button").click();
    await panel(page).getByRole("button", { name: "Undo usage" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Undo usage" });
    await dialog.getByLabel("Reason").fill(`Correct ${order.joNumber}`);
    await dialog.getByRole("button", { name: "Undo usage" }).click();
    await expect(usage.getByRole("cell").last()).toHaveText("Reversed");
    await page.reload();
    await expect(usage.getByRole("cell").last()).toHaveText("Reversed");
  }
  for (const serialNo of [originalNo, replacementNo]) {
    const [serial] = await call("GET", `/serials?serialNo=${serialNo}`);
    expect(serial).toMatchObject({ status: "GOOD", locationId: replacement.locationId, customerId: null, jobOrderId: null });
  }
});
