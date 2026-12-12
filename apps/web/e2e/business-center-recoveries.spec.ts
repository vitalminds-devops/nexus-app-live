import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { API, PASSWORD, captureFailures, resetAndSeed, signIn, warehouseTab } from "./support";

const route = "/business-center/recoveries";
const recoveries = "/terminated-subscriber-recoveries";
const businessCenterTabs = (page: Page) => page.getByRole("navigation", { name: "Business center" });
const recoveryTab = (page: Page) => businessCenterTabs(page).getByRole("link", { name: "Recoveries" });
const record = (dialog: Locator) => dialog.getByRole("button", { name: "Record recovery" });

captureFailures();
test.beforeAll(async () => { await resetAndSeed(); });

async function staffApi(request: APIRequestContext, login: "admin" | "inventory" | "dispatch") {
  const response = await request.post(`${API}/auth/login`, { data: { login, password: PASSWORD } });
  expect(response.ok()).toBeTruthy();
  const { accessToken } = await response.json();
  return async (method: string, path: string, data?: object) => {
    const result = await request.fetch(`${API}${path}`, {
      method, data, headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(result.ok(), `${method} ${path}`).toBeTruthy();
    return result.json();
  };
}

async function pickCustomer(dialog: Locator, name: string) {
  await dialog.getByLabel("Customer", { exact: true }).fill(name.split(" ")[0]);
  await dialog.getByRole("button", { name: new RegExp(`^${name}`) }).click();
}

async function openForm(page: Page) {
  await page.getByRole("button", { name: "Record recovery" }).click();
  return page.getByRole("dialog", { name: "Record recovery" });
}

function recoveryResponse(page: Page) {
  return page.waitForResponse((response) =>
    response.request().method() === "POST" && new URL(response.url()).pathname === recoveries);
}

test("BC records an installed unit and Inventory sees it after reload", async ({ browser }) => {
  const officer = await signIn(browser, "care");
  const inventory = await signIn(browser, "inventory");
  try {
    const warehouseRequests: string[] = [];
    officer.on("request", (request) => {
      const url = new URL(request.url());
      if (url.origin === API && /^\/(stock(?:[/-]|$)|serials(?:\/|$)|materials$|units$|categories$|reels$)/.test(url.pathname)) {
        warehouseRequests.push(url.pathname);
      }
    });
    await officer.goto("/business-center");
    await expect(officer.getByRole("link", { name: "Warehouse", exact: true })).toHaveCount(0);
    await expect(recoveryTab(officer)).toBeVisible();
    await recoveryTab(officer).click();
    const dialog = await openForm(officer);
    await pickCustomer(dialog, "Maria Dela Cruz");
    await dialog.getByLabel("Serial number").fill("HWTC5A3C1000");
    await expect(dialog.getByText("Installed · ONU-HG8145", { exact: true })).toBeVisible();
    await dialog.getByLabel("Receiving location").selectOption({ label: "Main warehouse" });
    const submitted = recoveryResponse(officer);
    await record(dialog).click();
    expect((await submitted).status()).toBe(201);
    await expect(dialog).toBeHidden();
    await officer.reload();
    const recovery = officer.getByRole("row").filter({ hasText: "HWTC5A3C1000" });
    await expect(recovery).toHaveCount(1);
    await expect(recovery).toContainText("Maria Dela Cruz");
    await expect(recovery).toContainText("Main warehouse");
    await expect(recovery).toContainText("Bea Reyes");
    expect(warehouseRequests).toEqual([]);

    await inventory.goto("/warehouse");
    await warehouseTab(inventory, "Serials & reels").click();
    await inventory.getByLabel("Search serial numbers").filter({ visible: true }).fill("HWTC5A3C1000");
    const serial = inventory.getByRole("row").filter({ hasText: "HWTC5A3C1000", visible: true });
    await expect(serial).toHaveCount(1);
    await expect(serial.getByRole("cell", { name: "Terminated", exact: true })).toBeVisible();
    await expect(serial.getByRole("cell", { name: "Main warehouse", exact: true })).toBeVisible();
  } finally {
    await officer.context().close();
    await inventory.context().close();
  }
});

test("a stale receiving location is refused without stock or recovery changes", async ({ browser, request }) => {
  const inventory = await staffApi(request, "inventory");
  const location = await inventory("POST", "/stock-locations", { name: "Phase 5 intake", type: "WAREHOUSE" });
  const officer = await signIn(browser, "care");
  const stockSnapshot = async () => ({
    recoveries: await inventory("GET", recoveries),
    movements: await inventory("GET", "/stock/movements"),
    serials: await inventory("GET", "/serials?serialNo=HWTC5A3C1001"),
    balances: await inventory("GET", "/stock/balances"),
  });
  try {
    await officer.goto(route);
    let dialog = await openForm(officer);
    await pickCustomer(dialog, "Maria Dela Cruz");
    await dialog.getByLabel("Serial number").fill("HWTC5A3C1001");
    await expect(dialog.getByText("No installed unit matches this customer and serial number.")).toBeVisible();
    await expect(record(dialog)).toBeDisabled();
    await dialog.getByRole("button", { name: "Change" }).click();
    await pickCustomer(dialog, "Jose Rizal");
    await expect(dialog.getByText("Installed · ONU-HG8145", { exact: true })).toBeVisible();
    await dialog.getByLabel("Receiving location").selectOption(location.id);
    await expect(record(dialog)).toBeEnabled();

    await inventory("PATCH", `/stock-locations/${location.id}`, { isActive: false });
    const before = await stockSnapshot();
    expect(before.serials).toEqual([expect.objectContaining({
      status: "INSTALLED", customerId: expect.any(String), locationId: null, serialNo: "HWTC5A3C1001",
    })]);
    const submitted = recoveryResponse(officer);
    await record(dialog).click();
    expect((await submitted).status()).toBe(404);
    await expect(dialog.getByRole("alert")).toHaveText("Unknown stock location");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Receiving location").locator("option", { hasText: "Phase 5 intake" })).toHaveCount(0);
    await expect(record(dialog)).toBeDisabled();
    await officer.reload();
    await expect(officer.getByRole("row").filter({ hasText: "HWTC5A3C1001" })).toHaveCount(0);
    expect(await stockSnapshot()).toEqual(before);
    dialog = await openForm(officer);
    await expect(dialog.getByLabel("Receiving location").locator("option", { hasText: "Main warehouse" })).toHaveCount(1);
    await expect(dialog.getByLabel("Receiving location").locator("option", { hasText: "Phase 5 intake" })).toHaveCount(0);
  } finally {
    await officer.context().close();
  }
});

test("a refused serial selection never switches to a different material", async ({ browser, request }) => {
  const inventory = await staffApi(request, "inventory");
  const dispatch = await staffApi(request, "dispatch");
  const serialNo = "HWTC5A3C1001";
  const [original] = await inventory("GET", `/serials?serialNo=${serialNo}`);
  const [unit] = await inventory("GET", "/units");
  const [crew] = await dispatch("GET", "/crews");
  const locations = await inventory("GET", "/stock-locations");
  const receiving = locations.find((location: { name: string }) => location.name === "Main warehouse");
  const alternative = await inventory("POST", "/materials", {
    code: "PHASE5-ALT", description: "Second material with the same serial", kind: "SERIALIZED", unitId: unit.id,
  });
  const now = new Date().toISOString();
  await inventory("POST", "/deliveries", {
    locationId: receiving.id, deliveryDate: now.slice(0, 10),
    items: [{ materialId: alternative.id, serials: [{ serialNo }] }],
  });
  const [second] = await inventory("GET", `/serials?serialNo=${serialNo}&materialId=${alternative.id}`);
  await inventory("POST", "/transfers", {
    fromLocationId: receiving.id, toLocationId: crew.stockLocationId, remarks: "Issue alternate test material",
    items: [{ materialId: alternative.id, serialIds: [second.id] }],
  });
  const job = await dispatch("POST", "/job-orders", { type: "REPAIR", customerId: original.customerId });
  const dispatched = await dispatch("POST", `/job-orders/${job.id}/transitions`, { to: "DISPATCHED", crewId: crew.id });
  await dispatch("POST", `/job-orders/${job.id}/transitions`, { to: "RESOLVED", accountNumber: "ACC-DEMO-1002", expectedDispatchId: dispatched.openDispatchId });
  await dispatch("POST", `/job-orders/${job.id}/usage`, { items: [{ materialId: alternative.id, serialId: second.id }] });

  const officer = await signIn(browser, "care");
  try {
    await officer.goto(route);
    const dialog = await openForm(officer);
    await pickCustomer(dialog, "Jose Rizal");
    await dialog.getByLabel("Serial number").fill(serialNo);
    const material = dialog.getByLabel("Material", { exact: true });
    await expect(material.locator("option")).toHaveCount(3);
    await dialog.getByLabel("Receiving location").selectOption(receiving.id);
    await expect(record(dialog)).toBeDisabled();
    await material.selectOption({ label: "ONU-HG8145" });
    await expect(record(dialog)).toBeEnabled();

    await inventory("POST", recoveries, {
      customerId: original.customerId, serialId: original.id, locationId: receiving.id, pulledOutAt: now,
    });
    const submitted = recoveryResponse(officer);
    await record(dialog).click();
    expect((await submitted).status()).toBe(409);
    await expect(dialog.getByRole("alert")).toHaveText("The serial is not installed at this customer");
    await expect(material.locator("option", { hasText: "ONU-HG8145" })).toHaveCount(0);
    await expect(material).toHaveValue("");
    await expect(record(dialog)).toBeDisabled();
    await material.selectOption({ label: alternative.code });
    await expect(record(dialog)).toBeEnabled();
    const [stillInstalled] = await inventory("GET", `/serials?serialNo=${serialNo}&materialId=${alternative.id}`);
    expect(stillInstalled).toMatchObject({ id: second.id, status: "INSTALLED", customerId: original.customerId });
  } finally {
    await officer.context().close();
  }
});

test("recovery navigation follows role access", async ({ browser, request }) => {
  const officer = await signIn(browser, "care");
  const dispatcher = await signIn(browser, "dispatch");
  const viewer = await signIn(browser, "viewer");
  const admin = await staffApi(request, "admin");
  let restrictedOfficer: Page | undefined;
  const restrict = (restricted: boolean) => admin("PUT", "/role-restrictions", {
    role: "BC_OFFICER", module: "TERMINATED_SUBSCRIBERS", restricted,
  });
  try {
    await officer.goto("/warehouse/recoveries");
    await expect(officer.getByRole("heading", { name: "Access denied" })).toBeVisible();
    await expect(officer.getByRole("link", { name: "Warehouse", exact: true })).toHaveCount(0);
    await dispatcher.goto(route);
    await expect(dispatcher.getByRole("heading", { name: "Access denied" })).toBeVisible();
    await expect(recoveryTab(dispatcher)).toHaveCount(0);
    await viewer.goto(route);
    await expect(viewer.getByRole("table")).toBeVisible();
    await expect(viewer.getByRole("button", { name: "Record recovery" })).toHaveCount(0);

    await restrict(true);
    restrictedOfficer = await signIn(browser, "care");
    await restrictedOfficer.goto(route);
    await expect(restrictedOfficer.getByRole("heading", { name: "Access denied" })).toBeVisible();
    await expect(recoveryTab(restrictedOfficer)).toHaveCount(0);
  } finally {
    await restrict(false);
    for (const page of [officer, dispatcher, viewer, restrictedOfficer]) await page?.context().close();
  }
});
