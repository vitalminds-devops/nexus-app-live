import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { API, PASSWORD, captureFailures, resetAndSeed, signIn, pickDateTime } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

let care: Page;
let dispatch: Page;
let viewer: Page;

async function seedOptions(request: APIRequestContext) {
  const login = await request.post(`${API}/auth/login`, { data: { login: "admin", password: PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = await login.json();
  const headers = { Authorization: `Bearer ${accessToken}` };
  const create = async (data: object) => {
    const response = await request.post(`${API}/log-options`, { headers, data });
    expect(response.ok()).toBeTruthy();
    return (await response.json()).id as string;
  };
  const reset = await create({ kind: "ACTION", name: "Hard Reset" });
  const ticket = await create({ kind: "ACTION", name: "Ticket Creation", forcesJobOrder: true });
  await create({ kind: "CONCERN", name: "No Connection", technicalActionIds: [reset, ticket], nonTechnicalActionIds: [reset] });
  await create({ kind: "CHANNEL", name: "Inbound Call" });
  await create({ kind: "CX_CATEGORY", name: "FiberX - Active" });
  for (const [name, status] of [["Maria", "ADS"], ["Jose", "PDS"]]) {
    const response = await request.get(`${API}/customers`, { headers, params: { q: name } });
    expect(response.ok()).toBeTruthy();
    const [customer] = await response.json();
    expect((await request.patch(`${API}/customers/${customer.id}`, { headers, data: { status } })).ok()).toBeTruthy();
  }
}

test.beforeAll(async ({ browser, playwright }) => {
  await resetAndSeed();
  const request = await playwright.request.newContext();
  try {
    await seedOptions(request);
  } finally {
    await request.dispose();
  }
  care = await signIn(browser, "care");
  dispatch = await signIn(browser, "dispatch");
  viewer = await signIn(browser, "viewer");
});

test.afterAll(async () => {
  for (const page of [care, dispatch, viewer]) await page?.context().close();
});

async function pickMaria(dialog: Locator) {
  await dialog.getByLabel("Customer", { exact: true }).fill("Maria");
  await dialog.getByRole("option", { name: /^Maria Dela Cruz/ }).click();
}

test("Dispatch creates an inbound log and opens a repair from its concern and action", async () => {
  await dispatch.goto("/business-center");
  await dispatch.getByRole("button", { name: "New communication log" }).click();
  const dialog = dispatch.getByRole("dialog", { name: "New communication log" });
  await pickMaria(dialog);
  await dialog.getByLabel("Channel", { exact: true }).selectOption({ label: "Inbound Call" });
  await dialog.getByLabel("Concern", { exact: true }).selectOption({ label: "No Connection" });
  await dialog.getByLabel("Service type").selectOption("NON_TECHNICAL");
  await expect(dialog.getByLabel("Action", { exact: true }).locator("option", { hasText: "Ticket Creation" })).toHaveCount(0);
  await dialog.getByLabel("Service type").selectOption("TECHNICAL");
  await dialog.getByLabel("Action", { exact: true }).selectOption({ label: "Ticket Creation" });
  await expect(dialog.getByLabel("Status", { exact: true })).toHaveValue("FOR_JO");
  await expect(dialog.getByLabel("Status", { exact: true })).toBeDisabled();
  await dialog.getByLabel("Job order type").selectOption("REPAIR");
  await dialog.getByLabel("Dispatch remarks").fill("Confirm signal at the modem");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  const row = dispatch.getByRole("row").filter({ hasText: "Ticket Creation" });
  await expect(row).toContainText("For dispatch");
  await expect(row.getByRole("button", { name: "Edit log" })).toHaveCount(0);
  await row.getByRole("button").click();
  await expect(dispatch.getByRole("dialog").getByText("Confirm signal at the modem")).toBeVisible();

  await care.goto("/business-center");
  await care.getByRole("row").filter({ hasText: "Ticket Creation" }).getByRole("button", { name: "Edit log" }).click();
  const edit = care.getByRole("dialog", { name: "Edit communication log" });
  await expect(edit.getByLabel("Status", { exact: true })).toBeDisabled();
  await edit.getByLabel("Remarks", { exact: true }).fill("Customer will be home");
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(care.getByRole("row").filter({ hasText: "Customer will be home" })).toContainText("For dispatch");
});

test("BC gets a conflict when another employee converts the callback on an open form", async ({ request }) => {
  await care.goto("/business-center");
  await care.getByRole("button", { name: "New communication log" }).click();
  const create = care.getByRole("dialog", { name: "New communication log" });
  await pickMaria(create);
  await create.getByLabel("Channel", { exact: true }).selectOption({ label: "Inbound Call" });
  await create.getByLabel("Concern", { exact: true }).selectOption({ label: "No Connection" });
  await create.getByLabel("Action", { exact: true }).selectOption({ label: "Hard Reset" });
  await create.getByLabel("Status", { exact: true }).selectOption("CALLBACK");
  await create.getByLabel("Remarks", { exact: true }).fill("Waiting for signal check");
  const created = care.waitForResponse((response) => response.url() === `${API}/communication-logs` && response.request().method() === "POST");
  await create.getByRole("button", { name: "Save", exact: true }).click();
  const createdResponse = await created;
  expect(createdResponse.status()).toBe(201);
  const { id } = await createdResponse.json();
  const path = `${API}/communication-logs/${id}`;

  const callback = care.getByRole("row").filter({ hasText: "Waiting for signal check" });
  await callback.getByRole("button", { name: "Edit log" }).click();
  const edit = care.getByRole("dialog", { name: "Edit communication log" });
  await edit.getByLabel("Status", { exact: true }).selectOption("RESOLVED");
  await edit.getByLabel("Remarks", { exact: true }).fill("Stale resolution");

  const login = await request.post(`${API}/auth/login`, { data: { login: "admin", password: PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = await login.json();
  const converted = await request.patch(path, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { status: "FOR_JO", jobOrder: { type: "VISIT", dispatchRemarks: "Check signal at the premises" } },
  });
  expect(converted.status()).toBe(200);

  const stale = care.waitForResponse((response) => response.url() === path && response.request().method() === "PATCH");
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  expect((await stale).status()).toBe(409);
  await expect(edit.getByText("The log opened a job order; resolve it there")).toBeVisible();
  await care.reload();
  await expect(callback.getByText("For JO", { exact: true })).toBeVisible();
  await expect(callback.getByText("For dispatch", { exact: true })).toBeVisible();
  await callback.getByRole("button", { name: "Edit log" }).click();
  await expect(edit.getByLabel("Status", { exact: true })).toBeDisabled();
  await edit.getByLabel("Remarks", { exact: true }).fill("Visit confirmed with customer");
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  const linked = care.getByRole("row").filter({ hasText: "Visit confirmed with customer" });
  await expect(linked.getByText("For JO", { exact: true })).toBeVisible();
  await linked.getByRole("button").filter({ hasText: /^VIS-/ }).click();
  await expect(care.getByRole("dialog").getByText("Check signal at the premises")).toBeVisible();
});

test("BC records call-outs for ADS and PDS subscribers", async () => {
  await care.goto("/business-center/outbound");
  await care.getByRole("row").filter({ hasText: "Maria Dela Cruz" }).getByRole("button", { name: "Log call" }).click();
  const dialog = care.getByRole("dialog", { name: "Log ADS call" });
  await dialog.getByLabel("Call outcome").selectOption("CONTACTED");
  await dialog.getByLabel("Remarks").fill("Callback scheduled");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(care.getByRole("region", { name: "Outbound call history" }).getByRole("row").filter({ hasText: "Callback scheduled" })).toContainText("Contacted");
  await care.getByLabel("Subscriber status").selectOption("PDS");
  const subscribers = care.getByRole("region", { name: "Subscribers" });
  await expect(subscribers.getByText("Jose Rizal")).toBeVisible();
  await expect(subscribers.getByText("Maria Dela Cruz")).toHaveCount(0);
  await subscribers.getByRole("row").filter({ hasText: "Jose Rizal" }).getByRole("button", { name: "Log call" }).click();
  const pdsDialog = care.getByRole("dialog", { name: "Log PDS call" });
  await pdsDialog.getByLabel("Call outcome").selectOption("BUSY_TONE");
  await pdsDialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(care.getByRole("region", { name: "Outbound call history" }).getByRole("row").filter({ hasText: "Jose Rizal" })).toContainText("Busy tone");
});

test("BC sees only eligible survey jobs and records ratings only when contacted", async () => {
  await care.goto("/business-center/surveys");
  await expect(care.getByText("No job orders are eligible for PIS.")).toBeVisible();
  await care.getByLabel("Survey type").selectOption("PRS");
  const queue = care.getByRole("region", { name: "Eligible job orders" });
  const maria = queue.getByRole("row").filter({ hasText: "Maria Dela Cruz" });
  await expect(maria).toHaveCount(1);
  await maria.getByRole("button", { name: "Record survey" }).click();
  let dialog = care.getByRole("dialog", { name: "Record PRS survey" });
  await dialog.getByLabel("Call outcome").selectOption("CONTACTED");
  const ratings = dialog.getByRole("group", { name: "Ratings (1–5)" }).getByRole("combobox");
  await expect(ratings).toHaveCount(9);
  for (const field of await ratings.all()) await field.selectOption("4");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(maria).toHaveCount(0);
  await care.getByText("View ratings").click();
  await expect(care.getByText("Technician knowledge", { exact: true })).toBeVisible();

  await queue.getByRole("row").filter({ hasText: "Jose Rizal" }).getByRole("button", { name: "Record survey" }).click();
  dialog = care.getByRole("dialog", { name: "Record PRS survey" });
  await dialog.getByLabel("Call outcome").selectOption("CONTACTED");
  await dialog.getByLabel("Call outcome").selectOption("BUSY_TONE");
  await expect(dialog.getByRole("group", { name: "Ratings (1–5)" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(care.getByRole("region", { name: "Survey history" }).getByRole("row").filter({ hasText: "Jose Rizal" })).toContainText("Busy tone");
});

test("BC records CX and both types of inquiries", async () => {
  await care.goto("/business-center/cx");
  await care.getByRole("button", { name: "New CX log" }).click();
  let dialog = care.getByRole("dialog", { name: "New CX log" });
  await pickMaria(dialog);
  await dialog.getByLabel("CX category").selectOption({ label: "FiberX - Active" });
  await dialog.getByLabel("Survey type").selectOption("PIS");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(care.getByRole("row").filter({ hasText: "Maria Dela Cruz" })).toContainText("FiberX - Active");

  await care.goto("/business-center/inquiries");
  await care.getByRole("button", { name: "New inquiry" }).click();
  dialog = care.getByRole("dialog", { name: "New inquiry" });
  await pickMaria(dialog);
  await dialog.getByLabel("Concern").fill("Billing date");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(care.getByRole("row").filter({ hasText: "Billing date" })).toContainText("Maria Dela Cruz");
  await care.getByRole("button", { name: "New inquiry" }).click();
  await dialog.getByLabel("Inquiry type").selectOption("NON_CLIENT");
  await dialog.getByLabel("Name", { exact: true }).fill("Walk-in Tester");
  await dialog.getByLabel("Concern").fill("Coverage");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(care.getByRole("row").filter({ hasText: "Coverage" })).toContainText("Walk-in Tester");
});

test("BC resolves an outage while Dispatch and Viewer have read-only access", async () => {
  await care.goto("/outages");
  await care.getByRole("button", { name: "New outage" }).click();
  let dialog = care.getByRole("dialog", { name: "New outage" });
  await dialog.getByLabel("Affected area").fill("West service area");
  await pickDateTime(dialog.page(), dialog.getByLabel("Started", { exact: true }), "2026-11-20T08:00");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  const row = care.getByRole("row").filter({ hasText: "West service area" });
  await row.getByRole("button", { name: "Edit outage" }).click();
  dialog = care.getByRole("dialog", { name: "Edit outage" });
  await pickDateTime(dialog.page(), dialog.getByLabel("Resolved", { exact: true }), "2026-11-20T09:00");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row).toHaveCount(0);
  await care.getByLabel("Outage status").selectOption("resolved");
  await expect(row).toContainText("Resolved");

  await dispatch.goto("/outages");
  await dispatch.getByLabel("Outage status").selectOption("resolved");
  await expect(dispatch.getByText("West service area")).toBeVisible();
  await expect(dispatch.getByRole("button", { name: /New outage|Edit outage/ })).toHaveCount(0);
  await dispatch.goto("/business-center/inquiries");
  await expect(dispatch.getByText("Walk-in Tester")).toBeVisible();
  await expect(dispatch.getByRole("button", { name: "New inquiry" })).toHaveCount(0);

  await viewer.goto("/business-center");
  await expect(viewer.getByText("Customer will be home")).toBeVisible();
  await expect(viewer.getByRole("button", { name: /New communication log|Edit log/ })).toHaveCount(0);
});
