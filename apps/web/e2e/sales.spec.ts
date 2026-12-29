import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { API, captureFailures, resetAndSeed, signIn, pickDateTime } from "./support";

captureFailures();
test.use({ actionTimeout: 10_000 });
test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const prospect = "Mara Salescheck";
const isp = "Phase 2 ISP";
const externalAgent = "Ari External";
const source = "Phase 2 Referral";
const plan = "Phase 2 ID";
const team = "Phase 2 Sales";
const leadPath = "/sales";

test("a quick-add retry recovers a committed lead after a rejected save and a lost response", async ({ browser }) => {
  await resetAndSeed();
  const sales = await signIn(browser, "sales");
  await sales.goto(leadPath);
  await sales.getByRole("button", { name: "New lead" }).click();
  const dialog = sales.getByRole("dialog", { name: "New lead" });
  await dialog.getByRole("button", { name: /Add a new prospect/ }).click();
  await dialog.getByLabel("First name").fill("Rae");
  await dialog.getByLabel("Last name").fill("Retry");
  const save = dialog.getByRole("button", { name: "Save", exact: true });
  let submissions = 0;
  let committed: { id: string; customerId: string } | undefined;
  let authorization: string | null = null;
  await sales.route(/\/leads(?:\/prospect)?$/, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    authorization = await route.request().headerValue("authorization");
    submissions++;
    if (submissions === 1) {
      const body = route.request().postDataJSON();
      const invalidAgent = { externalAgentId: "00000000-0000-4000-8000-000000000001" };
      const response = await route.fetch({
        postData: body.lead ? { ...body, lead: { ...body.lead, ...invalidAgent } } : { ...body, ...invalidAgent },
      });
      return route.fulfill({ response });
    }
    if (submissions === 2) {
      const response = await route.fetch();
      if (response.ok()) committed = await response.json();
      return route.abort("failed");
    }
    return route.continue();
  });

  async function savedCustomers() {
    const response = await sales.request.get(`${API}/customers?q=Retry`, { headers: { Authorization: authorization! } });
    expect(response.ok()).toBe(true);
    return response.json();
  }

  await save.click();
  await expect(dialog.getByText("Unknown external agent")).toBeVisible();
  expect(await savedCustomers()).toEqual([]);

  await save.click();
  await expect(dialog.getByText("Could not save the lead")).toBeVisible();
  expect(committed).toBeDefined();
  await dialog.locator("form").evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(dialog).toBeHidden();
  expect(submissions).toBe(3);
  await sales.reload();
  await expect(rowFor(sales, "Rae Retry")).toHaveCount(1);
  expect(await savedCustomers()).toEqual([expect.objectContaining({ id: committed!.customerId, status: "PROSPECT" })]);
  const leads = await sales.request.get(`${API}/leads?customerId=${committed!.customerId}`, { headers: { Authorization: authorization! } });
  expect(leads.ok()).toBe(true);
  expect(await leads.json()).toEqual([expect.objectContaining({ id: committed!.id })]);
});

test("a changed quick-add can recover the original and explicitly start a distinct submission", async ({ browser }) => {
  await resetAndSeed();
  const sales = await signIn(browser, "sales");
  await sales.goto(leadPath);
  await sales.getByRole("button", { name: "New lead" }).click();
  const dialog = sales.getByRole("dialog", { name: "New lead" });
  await dialog.getByRole("button", { name: /Add a new prospect/ }).click();
  await dialog.getByLabel("First name").fill("Rae");
  await dialog.getByLabel("Last name").fill("Conflictcheck");
  const save = dialog.getByRole("button", { name: "Save", exact: true });
  const ids: string[] = [];
  let authorization: string | null = null;
  let original: { id: string; customerId: string } | undefined;
  await sales.route("**/leads/prospect", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    authorization = await route.request().headerValue("authorization");
    ids.push(route.request().postDataJSON().submissionId);
    if (ids.length !== 1) return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    original = await response.json();
    await route.abort("failed");
  });

  await save.click();
  await expect(dialog.getByText("Could not save the lead")).toBeVisible();
  await dialog.getByLabel("First name").fill("Tess");
  await save.click();
  await expect(dialog.getByText(/The original submission has already been saved/)).toBeVisible();
  await expect(save).toBeDisabled();
  await expect(rowFor(sales, "Tess Conflictcheck")).toHaveCount(0);
  expect(ids).toEqual([ids[0], ids[0]]);

  await dialog.getByRole("button", { name: "Recover original submission" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Original saved prospect: Rae Conflictcheck");
  await expect(dialog.getByLabel("First name")).toHaveValue("Tess");
  await dialog.getByRole("button", { name: "Start distinct submission" }).click();
  expect(ids).toHaveLength(2);
  await save.click();
  await expect(dialog).toBeHidden();
  expect(ids).toHaveLength(3);
  expect(ids[2]).not.toBe(ids[0]);

  const headers = { Authorization: authorization! };
  const customers = await sales.request.get(`${API}/customers?q=Conflictcheck`, { headers });
  const leads = await sales.request.get(`${API}/leads`, { headers });
  expect(customers.ok() && leads.ok()).toBe(true);
  const savedCustomers = await customers.json();
  expect(savedCustomers).toEqual([
    expect.objectContaining({ firstName: "Tess" }),
    expect.objectContaining({ id: original!.customerId, firstName: "Rae" }),
  ]);
  expect(await leads.json()).toEqual([
    expect.objectContaining({ customerId: savedCustomers[0].id, prospectSubmissionId: ids[2] }),
    expect.objectContaining({ id: original!.id, customerId: original!.customerId, prospectSubmissionId: ids[0] }),
  ]);
});

test("dismissing a quick-add after a lost response shows the saved lead without a reload", async ({ browser }) => {
  await resetAndSeed();
  const sales = await signIn(browser, "sales");
  await sales.goto(leadPath);
  await expect(sales.getByText("No leads here.")).toBeVisible();
  await sales.getByRole("button", { name: "New lead" }).click();
  const dialog = sales.getByRole("dialog", { name: "New lead" });
  await dialog.getByRole("button", { name: /Add a new prospect/ }).click();
  await dialog.getByLabel("First name").fill("Rae");
  await dialog.getByLabel("Last name").fill("Retry");
  await sales.route("**/leads/prospect", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    await route.abort("failed");
  });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByText("Could not save the lead")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(rowFor(sales, "Rae Retry")).toHaveCount(1);
});

const queueTab = (page: Page, name: string) => page.getByRole("tab", { name: new RegExp(`^${name} `, "i") });
const rowFor = (page: Page, text: string) => page.locator("tbody").getByRole("row").filter({ hasText: text });
const queueActions = (page: Page, jo: string) => page.getByRole("button", { name: `Actions for ${jo}`, exact: true });
const countIs = (page: Page, name: string, count: number) =>
  expect(queueTab(page, name)).toHaveAccessibleName(new RegExp(`^${name} ${count} job orders$`, "i"));

function responseTo(page: Page, method: string, pathname: string) {
  return page.waitForResponse((response) =>
    response.request().method() === method && new URL(response.url()).origin === API && new URL(response.url()).pathname === pathname);
}

async function reference(admin: Page, section: string, noun: string, fill: (dialog: Locator) => Promise<void>) {
  await admin.getByRole("navigation", { name: "Reference lists" }).getByRole("button", { name: section, exact: true }).click();
  await admin.getByRole("button", { name: `New ${noun}`, exact: true }).click();
  const dialog = admin.getByRole("dialog", { name: `New ${noun}` });
  await fill(dialog);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog).toBeHidden();
}

async function configureSales(admin: Page) {
  await admin.goto("/settings");
  await admin.getByRole("tab", { name: "Reference data" }).click();
  await reference(admin, "Plans", "plan", async (dialog) => {
    await dialog.getByLabel("Family").fill("Fiber");
    await dialog.getByLabel("Name", { exact: true }).fill(plan);
    await dialog.getByLabel("ID (front)").check();
  });
  await reference(admin, "Sales sources", "sales source", async (dialog) => {
    await dialog.getByLabel(/Sales agent/i).check();
    await dialog.getByLabel("Name", { exact: true }).fill(source);
  });
  await reference(admin, "Sales teams", "sales team", (dialog) => dialog.getByLabel("Name", { exact: true }).fill(team));
  await reference(admin, "ISP providers", "ISP provider", (dialog) => dialog.getByLabel("Name", { exact: true }).fill(isp));
  await reference(admin, "External agents", "external agent", async (dialog) => {
    await dialog.getByLabel("First name").fill("Ari");
    await dialog.getByLabel("Last name").fill("External");
    await dialog.getByLabel("Sales team").selectOption({ label: team });
  });
}

async function leadAction(page: Page, customer: string, action: string) {
  // Close deal is the row's pill; Edit lead is in its menu.
  if (action === "Close deal") await page.getByRole("button", { name: `Close deal ${customer}`, exact: true }).click();
  else {
    await page.getByRole("button", { name: `Actions for ${customer}`, exact: true }).click();
    await page.getByRole("menuitem", { name: action, exact: true }).click();
  }
  return page.getByRole("dialog", { name: action, exact: true });
}

async function pickAddress(dialog: Locator, street: string, barangayIndex = 1) {
  const province = dialog.getByLabel("Province", { exact: true });
  const city = dialog.getByLabel("City / municipality");
  const barangay = dialog.getByLabel("Barangay", { exact: true });
  await province.selectOption({ label: "Oriental Mindoro" });
  await city.selectOption({ label: "City of Calapan" });
  await expect(barangay.locator("option").nth(barangayIndex)).toBeAttached();
  const barangayCode = await barangay.selectOption({ index: barangayIndex });
  await dialog.getByLabel("Street", { exact: true }).fill(street);
  return {
    serviceProvinceCode: await province.inputValue(),
    serviceCityCode: await city.inputValue(),
    serviceBarangayCode: barangayCode[0],
    serviceStreet: street,
  };
}

async function fillDeal(dialog: Locator, planName: string, sourceName: string) {
  await dialog.getByLabel("Plan", { exact: true }).selectOption({ label: planName });
  await dialog.getByLabel("Sales source").selectOption({ label: sourceName });
  await dialog.getByLabel("Installation type").fill("New installation");
}

// Row verbs for the moves these tests make (the row's pill or, when it is not the primary, its menu).
const VERB: Record<string, string> = { "For validation": "Verify", "For confirmation": "Validate", "For dispatch": "Confirm", Dispatched: "Dispatch", Activated: "Activate" };

async function move(page: Page, jo: string, to: string, fill?: (dialog: Locator) => Promise<void>) {
  await expect(page.getByRole("link", { name: `Open ${jo}` }).or(rowFor(page, jo)).first()).toBeVisible();
  const pill = page.getByRole("button", { name: `${VERB[to]} ${jo}`, exact: true });
  if (await pill.count()) await pill.click();
  else {
    await queueActions(page, jo).click();
    await page.getByRole("menuitem", { name: VERB[to], exact: true }).click();
  }
  const dialog = page.getByRole("dialog", { name: `${jo} → ${to}`, exact: true });
  await fill?.(dialog);
  await dialog.getByRole("button", { name: `Move to ${to}`, exact: true }).click();
  await expect(dialog).toBeHidden();
}

async function hold(page: Page, jo: string, reason: string) {
  await queueActions(page, jo).click();
  await page.getByRole("menuitem", { name: `Put on hold: ${reason}`, exact: true }).click();
  await expect(rowFor(page, jo)).toContainText(reason);
}

function localTime(minutesFromNow: number) {
  const time = new Date(Date.now() + minutesFromNow * 60_000);
  return new Date(time.getTime() - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

async function customerOverview(page: Page) {
  if (!/\/customers\/[0-9a-f-]{36}/.test(page.url())) {
    await page.goto("/customers");
    await rowFor(page, prospect).click();
  }
  return page.getByRole("tabpanel", { name: "Overview" });
}

function customerValue(overview: Locator, label: string) {
  return overview.getByText(label, { exact: true }).locator("..").locator("dd");
}

test("a KYC-gated lead reaches activation through the Sales queues", async ({ browser }) => {
  test.setTimeout(120_000);
  await resetAndSeed();
  const admin = await signIn(browser, "admin");
  const sales = await signIn(browser, "sales");
  const support = await signIn(browser, "sales-support");
  const cx = await signIn(browser, "care");
  const dispatch = await signIn(browser, "dispatch");
  const lead = await test.step("configure the catalogue and save the lead references", async () => {
    await configureSales(admin);
    await sales.goto(leadPath);
    await sales.getByRole("button", { name: "New lead" }).click();
    const dialog = sales.getByRole("dialog", { name: "New lead" });
    await dialog.getByRole("button", { name: /Add a new prospect/ }).click();
    await dialog.getByLabel("First name").fill("Mara");
    await dialog.getByLabel("Last name").fill("Salescheck");
    await pickAddress(dialog, "1 Prospect Street");
    await dialog.getByLabel("Current ISP").selectOption({ label: isp });
    const [externalAgentId] = await dialog.getByLabel("External agent").selectOption({ label: externalAgent });
    const created = responseTo(sales, "POST", "/leads/prospect");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    const response = await created;
    const saved = await response.json();
    const authorization = await response.request().headerValue("authorization");
    expect(authorization).toBeTruthy();
    expect(saved).toMatchObject({ externalAgentId, existingIspId: expect.any(String) });
    await expect(dialog).toBeHidden();

    await sales.reload();
    const edit = await leadAction(sales, prospect, "Edit lead");
    await expect(edit.getByLabel("Current ISP").locator("option:checked")).toHaveText(isp);
    await expect(edit.getByLabel("External agent")).toHaveValue(externalAgentId);
    await edit.getByLabel("External agent").selectOption("");
    await edit.getByRole("button", { name: "Save", exact: true }).click();
    await expect(edit).toBeHidden();
    await sales.reload();
    await leadAction(sales, prospect, "Edit lead");
    await expect(edit.getByLabel("External agent")).toHaveValue("");
    await expect(edit.getByLabel("Current ISP").locator("option:checked")).toHaveText(isp);
    await edit.getByLabel("External agent").selectOption({ label: externalAgent });
    await edit.getByRole("button", { name: "Save", exact: true }).click();
    await expect(edit).toBeHidden();
    return { ...saved, authorization };
  });

  const jo = await test.step("require KYC and create exactly one Verification job order", async () => {
    await countIs(sales, "Verification", 0);
    const dialog = await leadAction(sales, prospect, "Close deal");
    await fillDeal(dialog, `Fiber · ${plan}`, source);
    const grey = dialog.getByRole("button", { name: "1 KYC file missing" });
    await expect(grey).toHaveAttribute("aria-disabled", "true");
    // Enter and click ignore the grey pill: no request leaves.
    let closes = 0;
    sales.on("request", (r) => r.method() === "POST" && r.url().endsWith("/close-deal") && closes++);
    await grey.press("Enter");
    await grey.click();
    const headers = { Authorization: lead.authorization };
    const persisted = await sales.request.get(`${API}/leads/${lead.id}`, { headers });
    expect(persisted.ok()).toBe(true);
    expect(await persisted.json()).toMatchObject({ jobOrder: null });
    const verification = await sales.request.get(`${API}/job-orders?status=FOR_VERIFICATION&customerId=${lead.customerId}`, { headers });
    expect(verification.ok()).toBe(true);
    expect(await verification.json()).toEqual([]);

    const upload = await Promise.all([
      sales.waitForEvent("filechooser"),
      dialog.getByRole("button", { name: "Upload", exact: true }).click(),
    ]);
    await upload[0].setFiles(path.join(__dirname, "fixtures", "sample.pdf"));
    await expect(dialog.getByRole("button", { name: "Download sample.pdf" })).toBeVisible();
    const close = dialog.getByRole("button", { name: "Close deal", exact: true });
    await expect(close).not.toHaveAttribute("aria-disabled", "true");
    expect(closes).toBe(0);
    await dialog.getByRole("radio", { name: "Another address", exact: true }).click();
    await expect(dialog.getByRole("radio", { name: "Another address", exact: true })).toBeChecked();
    await close.click();
    await expect(dialog.getByLabel("Province", { exact: true })).toHaveAccessibleDescription("Pick a province.");
    const address = await pickAddress(dialog, "9 Installation Street", 2);
    const closed = responseTo(sales, "POST", `/leads/${lead.id}/close-deal`);
    await close.click();
    const result = await closed;
    expect(result.ok()).toBe(true);
    const { jobOrder } = await result.json();
    await expect(dialog).toBeHidden();
    await sales.reload();
    await expect(sales.getByText("No leads here.")).toBeVisible();
    await expect(rowFor(sales, prospect)).toHaveCount(0);
    await countIs(sales, "Verification", 1);
    await queueTab(sales, "Verification").click();
    await expect(rowFor(sales, prospect)).toHaveCount(1);
    await expect(rowFor(sales, prospect)).toContainText(jobOrder.joNumber);
    await expect(queueActions(sales, jobOrder.joNumber)).toHaveCount(0);
    const details = responseTo(sales, "GET", `/job-orders/${jobOrder.id}`);
    await rowFor(sales, prospect).click();
    await expect(sales).toHaveURL(new RegExp(`/job-orders/${jobOrder.id}`));
    await expect(sales.getByText(/^9 Installation Street,/)).toBeVisible();
    await expect(sales.getByRole("button", { name: /^More actions for / })).toHaveCount(0);
    expect(await (await details).json()).toMatchObject({
      ...address,
      customerId: lead.customerId,
      externalAgentId: lead.externalAgentId,
      status: "FOR_VERIFICATION",
    });
    return jobOrder;
  });

  const installationSchedule = await test.step("verify role permissions and advance the same order through Sales", async () => {
    const nextCounts = responseTo(cx, "GET", "/job-orders/counts");
    await cx.goto(`${leadPath}?tab=FOR_VERIFICATION`);
    const headers = { Authorization: (await (await nextCounts).request().headerValue("authorization"))! };
    const url = `${API}/job-orders/${jo.id}`;
    const historyBefore = await cx.request.get(`${url}/history`, { headers });
    expect(historyBefore.ok()).toBe(true);
    const history = await historyBefore.json();
    expect(history).toEqual([expect.objectContaining({ toStatus: "FOR_VERIFICATION" })]);
    const forbiddenMove = await cx.request.post(`${url}/transitions`, { headers, data: { to: "FOR_VALIDATION" } });
    const forbiddenHold = await cx.request.post(`${url}/hold`, { headers, data: { holdReason: "FOR_COMPLIANCE" } });
    expect(forbiddenMove.status()).toBe(403);
    expect(forbiddenHold.status()).toBe(403);
    expect(await (await cx.request.get(url, { headers })).json()).toMatchObject({ status: "FOR_VERIFICATION", holdReason: null });
    const historyAfter = await cx.request.get(`${url}/history`, { headers });
    expect(historyAfter.ok()).toBe(true);
    expect(await historyAfter.json()).toEqual(history);
    // No moves and no holds for this role: the row has neither a pill nor a menu.
    await expect(queueActions(cx, jo.joNumber)).toHaveCount(0);

    await support.goto(`${leadPath}?tab=FOR_VERIFICATION`);
    await countIs(support, "Verification", 1);
    await countIs(support, "Validation", 0);
    await hold(support, jo.joNumber, "For compliance");
    await support.reload();
    await countIs(support, "Verification", 1);
    await expect(rowFor(support, jo.joNumber)).toContainText("For compliance");
    await cx.reload();
    await expect(rowFor(cx, jo.joNumber)).toContainText("For compliance");
    await expect(queueActions(cx, jo.joNumber)).toHaveCount(0);

    await move(support, jo.joNumber, "For validation");
    await countIs(support, "Verification", 0);
    await countIs(support, "Validation", 1);
    await expect(support.getByText("Nothing to verify.")).toBeVisible();
    await expect(rowFor(support, jo.joNumber)).toHaveCount(0);
    await queueTab(support, "Validation").click();
    await expect(rowFor(support, jo.joNumber)).toBeVisible();
    await expect(rowFor(support, jo.joNumber)).not.toContainText("For compliance");

    await countIs(support, "Confirmation", 0);
    await move(support, jo.joNumber, "For confirmation");
    await countIs(support, "Validation", 0);
    await countIs(support, "Confirmation", 1);
    await expect(support.getByText("Nothing to validate.")).toBeVisible();
    await expect(rowFor(support, jo.joNumber)).toHaveCount(0);

    await cx.goto(`${leadPath}?tab=FOR_CONFIRMATION`);
    await countIs(cx, "Confirmation", 1);
    await hold(cx, jo.joNumber, "For callback");
    await cx.reload();
    await countIs(cx, "Confirmation", 1);
    await expect(rowFor(cx, jo.joNumber)).toContainText("For callback");
    const schedule = localTime(60);
    const confirmed = responseTo(cx, "POST", `/job-orders/${jo.id}/transitions`);
    await move(cx, jo.joNumber, "For dispatch", (dialog) => pickDateTime(dialog.page(), dialog.getByLabel("Installation schedule"), schedule));
    expect(await (await confirmed).json()).toMatchObject({
      status: "FOR_DISPATCH",
      installationSchedule: new Date(schedule).toISOString(),
      holdReason: null,
    });
    await countIs(cx, "Confirmation", 0);
    await expect(cx.getByText("Nothing to confirm.")).toBeVisible();
    await expect(rowFor(cx, jo.joNumber)).toHaveCount(0);
    return new Date(schedule).toISOString();
  });

  await test.step("save customer terms and activate through Dispatch", async () => {
    let overview = await customerOverview(support);
    await expect(customerValue(overview, "Account number")).toHaveText("—");
    await expect(support.getByText(/1 Prospect Street,/)).toBeVisible();
    await support.getByRole("button", { name: "Edit", exact: true }).click();
    const edit = support.getByRole("dialog", { name: "Edit customer" });
    await edit.getByLabel("Credit limit (₱)").fill("25000.00");
    await edit.getByLabel("Payment terms").fill("Net 30");
    await edit.getByLabel("Tax ID / VAT").fill("123-456-789");
    await edit.getByRole("button", { name: "Save", exact: true }).click();
    await expect(edit).toBeHidden();
    await support.reload();
    overview = await customerOverview(support);
    await expect(customerValue(overview, "Credit limit")).toHaveText("₱25,000.00");
    await expect(customerValue(overview, "Payment terms")).toHaveText("Net 30");
    await expect(customerValue(overview, "Tax ID / VAT")).toHaveText("123-456-789");
    await support.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(edit.getByLabel("Credit limit (₱)")).toHaveValue(/^25000(?:\.00)?$/);
    await expect(edit.getByLabel("Payment terms")).toHaveValue("Net 30");
    await expect(edit.getByLabel("Tax ID / VAT")).toHaveValue("123-456-789");
    await edit.getByRole("button", { name: "Cancel", exact: true }).click();

    await dispatch.goto("/dispatch");
    await dispatch.getByRole("link", { name: "For dispatch 1", exact: true }).click();
    await expect(rowFor(dispatch, jo.joNumber)).toHaveCount(1);
    await expect(rowFor(dispatch, jo.joNumber)).not.toContainText("For callback");
    const dispatchDetails = responseTo(dispatch, "GET", `/job-orders/${jo.id}`);
    await rowFor(dispatch, jo.joNumber).click();
    const order = await dispatchDetails;
    expect(order.ok()).toBe(true);
    expect(await order.json()).toMatchObject({ status: "FOR_DISPATCH", installationSchedule, holdReason: null });
    await dispatch.goBack();
    await move(dispatch, jo.joNumber, "Dispatched", async (dialog) => {
      await dialog.getByLabel("Leader", { exact: true }).selectOption({ label: "Teo Ramos · Crew Alpha" });
      await expect(dialog.getByRole("checkbox", { name: "Lia Cruz" })).toBeChecked();
      await pickDateTime(dialog.page(), dialog.getByLabel("Dispatch day and time"), localTime(1));
    });

    await dispatch.goto("/job-orders?status=DISPATCHED");
    await move(dispatch, jo.joNumber, "Activated", async (dialog) => {
      await pickDateTime(dialog.page(), dialog.getByLabel(/^Completed/), localTime(2));
      await dialog.getByLabel("NAP code", { exact: true }).fill("NAP-PHASE2");
      await dialog.getByLabel("NAP port", { exact: true }).fill("2");
      await dialog.getByLabel("Modem serial number").fill("MODEM-PHASE2-001");
      await dialog.getByLabel("Bundle box serial number").fill("BOX-PHASE2-001");
      await dialog.getByLabel("Converge JO number").fill("CV-PHASE2-001");
      await dialog.getByLabel("Order number", { exact: true }).fill("ORDER-PHASE2-001");
      await dialog.getByLabel("Customer account number").fill("ACC-PHASE2-001");
      await pickDateTime(dialog.page(), dialog.getByLabel("Activated", { exact: true }), localTime(3));
    });
    await dispatch.goto("/job-orders?status=ACTIVATED");
    await expect(rowFor(dispatch, jo.joNumber)).toHaveCount(1);
    await support.reload();
    overview = await customerOverview(support);
    await expect(support.getByRole("heading", { level: 1 }).locator("..").getByText("Active", { exact: true })).toBeVisible();
    await expect(customerValue(overview, "Account number")).toHaveText("ACC-PHASE2-001");
    await expect(customerValue(overview, "Credit limit")).toHaveText("₱25,000.00");
    await expect(customerValue(overview, "Payment terms")).toHaveText("Net 30");
    await expect(customerValue(overview, "Tax ID / VAT")).toHaveText("123-456-789");
  });
});

test("close deal can use the customer address and omit external attribution", async ({ browser }) => {
  await resetAndSeed();
  const sales = await signIn(browser, "sales");
  await sales.goto(leadPath);
  await sales.getByRole("button", { name: "New lead" }).click();
  const lead = sales.getByRole("dialog", { name: "New lead" });
  await lead.getByRole("button", { name: /Add a new prospect/ }).click();
  await lead.getByLabel("First name").fill("Mara");
  await lead.getByLabel("Last name").fill("Salescheck");
  const customerAddress = await pickAddress(lead, "1 Prospect Street");
  const created = responseTo(sales, "POST", "/leads/prospect");
  await lead.getByRole("button", { name: "Save", exact: true }).click();
  const { id } = await (await created).json();
  const dialog = await leadAction(sales, prospect, "Close deal");
  await fillDeal(dialog, "Fiber · Fiber 100", "Walk-in");
  await dialog.getByRole("radio", { name: "Another address", exact: true }).click();
  await expect(dialog.getByRole("radio", { name: "Another address", exact: true })).toBeChecked();
  await pickAddress(dialog, "9 Installation Street", 2);
  await dialog.getByRole("radio", { name: "The customer's address", exact: true }).click();
  await expect(dialog.getByRole("radio", { name: "The customer's address", exact: true })).toBeChecked();
  const closed = responseTo(sales, "POST", `/leads/${id}/close-deal`);
  const details = sales.waitForResponse((response) => response.request().method() === "GET" && new URL(response.url()).origin === API &&
    /^\/job-orders\/[0-9a-f-]{36}$/.test(new URL(response.url()).pathname) && response.ok());
  await dialog.getByRole("button", { name: "Close deal", exact: true }).click();
  const result = await closed;
  expect(result.ok()).toBe(true);
  for (const field of Object.keys(customerAddress)) {
    expect(result.request().postDataJSON()).not.toHaveProperty(field);
  }
  expect(await (await details).json()).toMatchObject({ ...customerAddress, externalAgentId: null });
});

test("a platform admin picks lead references from the prospect's tenant", async ({ browser }) => {
  await resetAndSeed();
  const root = await signIn(browser, "root");
  await root.goto("/tenants");
  await root.getByRole("button", { name: "New tenant" }).click();
  const tenant = root.getByRole("dialog");
  await tenant.getByLabel("Name", { exact: true }).fill("Other Sales tenant");
  await tenant.getByLabel("Slug").fill("other-sales");
  await tenant.getByRole("button", { name: "Create tenant" }).click();
  await expect(tenant).toBeHidden();
  await root.goto("/settings");
  await root.getByRole("button", { name: "Choose a tenant", exact: true }).click();
  await root.getByRole("menuitem", { name: "Other Sales tenant", exact: true }).click();
  await root.getByRole("tab", { name: "Reference data" }).click();
  await reference(root, "External agents", "external agent", async (dialog) => {
    await dialog.getByLabel("First name").fill("Other");
    await dialog.getByLabel("Last name").fill("Agent");
  });
  await root.getByRole("button", { name: "Other Sales tenant", exact: true }).click();
  await root.getByRole("menuitem", { name: "Demo MSP", exact: true }).click();
  await reference(root, "External agents", "external agent", async (dialog) => {
    await dialog.getByLabel("First name").fill("Demo");
    await dialog.getByLabel("Last name").fill("Agent");
  });
  await root.getByRole("link", { name: "Pipeline", exact: true }).click();
  await root.getByRole("button", { name: "New lead" }).click();
  const dialog = root.getByRole("dialog", { name: "New lead" });
  await dialog.getByRole("button", { name: /Add a new prospect/ }).click();
  const picker = dialog.getByLabel("External agent");
  await expect(picker.locator("option")).toHaveText(["None", "Demo Agent"]);
  await dialog.getByLabel("First name").fill("Mara");
  await dialog.getByLabel("Last name").fill("Salescheck");
  await picker.selectOption({ label: "Demo Agent" });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await root.getByRole("button", { name: "Demo MSP", exact: true }).click();
  await root.getByRole("menuitem", { name: "Other Sales tenant", exact: true }).click();
  const edit = await leadAction(root, prospect, "Edit lead");
  const editPicker = edit.getByLabel("External agent");
  await expect(editPicker.locator("option")).toHaveText(["None", "Demo Agent"]);
  await expect(editPicker.locator("option:checked")).toHaveText("Demo Agent");
});
