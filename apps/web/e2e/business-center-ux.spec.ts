import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { API, PASSWORD, WEB, captureFailures, resetAndSeed, signIn, pickDateTime, clearDay } from "./support";

// UI/UX Phase 04F regressions (docs/superpowers/plans/2026-12-15-uiux-phase-04f-business-center.md).
captureFailures();

const CORS = { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" };
const unavailable = (route: Route) => route.request().method() === "GET"
  ? route.fulfill({ status: 503, headers: CORS, json: { message: "Controlled read failure" } })
  : route.fallback();

let token = "";
let mariaId = "";
let care: Page;

async function api<T>(method: string, path: string, data?: object): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: data && JSON.stringify(data),
  });
  expect(response.ok, `${method} ${path}`).toBeTruthy();
  return response.json() as Promise<T>;
}

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  const login = await fetch(`${API}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: "admin", password: PASSWORD }) });
  token = (await login.json()).accessToken;
  const option = async (data: object) => (await api<{ id: string }>("POST", "/log-options", data)).id;
  const reset = await option({ kind: "ACTION", name: "Hard Reset" });
  const ticket = await option({ kind: "ACTION", name: "Ticket Creation", forcesJobOrder: true });
  await option({ kind: "CONCERN", name: "No Connection", technicalActionIds: [reset, ticket], nonTechnicalActionIds: [reset] });
  await option({ kind: "CHANNEL", name: "Inbound Call" });
  await option({ kind: "CX_CATEGORY", name: "FiberX - Active" });
  [{ id: mariaId }] = await api<{ id: string }[]>("GET", "/customers?q=Maria");
  care = await signIn(browser, "care");
});

test.afterAll(async () => {
  await care?.context().close();
});

function requests(page: Page, method: string, path: string) {
  const sent: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (request.method() === method && url.origin === API && url.pathname === path) sent.push(url.pathname);
  });
  return sent;
}

async function submitThrice(dialog: Locator) {
  await dialog.locator("form").evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); form.requestSubmit(); });
}

async function pickMaria(dialog: Locator) {
  await dialog.getByLabel("Customer", { exact: true }).fill("Maria");
  await dialog.getByRole("option", { name: /^Maria Dela Cruz/ }).click();
}

async function openForJoLog(page: Page) {
  await page.getByRole("button", { name: "New communication log" }).click();
  const dialog = page.getByRole("dialog", { name: "New communication log" });
  await pickMaria(dialog);
  await dialog.getByLabel("Channel", { exact: true }).selectOption({ label: "Inbound Call" });
  await dialog.getByLabel("Concern", { exact: true }).selectOption({ label: "No Connection" });
  await dialog.getByLabel("Action", { exact: true }).selectOption({ label: "Ticket Creation" });
  return dialog;
}

const focused = (page: Page) => page.evaluate(() => {
  const el = document.activeElement as HTMLElement | null;
  return !el || el === document.body ? "BODY" : (el.getAttribute("aria-label") ?? el.textContent ?? "").trim();
});

test("B1: three submits of a FOR_JO communication log record one log and one job order", async () => {
  const repairs = async () => (await api<unknown[]>("GET", `/job-orders?type=REPAIR&customerId=${mariaId}&limit=100`)).length;
  const before = await repairs();
  const posts = requests(care, "POST", "/communication-logs");
  await care.goto("/business-center");
  const dialog = await openForJoLog(care);
  await dialog.getByLabel("Job order type").selectOption("REPAIR");
  await dialog.getByLabel("Remarks", { exact: true }).fill("B1 triple FOR_JO");
  await submitThrice(dialog);
  await expect(dialog).toBeHidden();
  await expect(care.getByRole("row").filter({ hasText: "B1 triple FOR_JO" })).toHaveCount(1);
  expect(posts).toHaveLength(1);
  const logs = await api<{ remarks: string | null }[]>("GET", "/communication-logs?limit=100");
  expect(logs.filter((log) => log.remarks === "B1 triple FOR_JO")).toHaveLength(1);
  expect(await repairs()).toBe(before + 1);
});

test("B1: a refused outage save can be corrected and saved with exactly one more request", async () => {
  const posts = requests(care, "POST", "/outages");
  await care.goto("/outages");
  await care.getByRole("button", { name: "New outage" }).click();
  const dialog = care.getByRole("dialog", { name: "New outage" });
  await dialog.getByLabel("Affected area").fill("B1 refused area");
  await pickDateTime(dialog.page(), dialog.getByLabel("Started", { exact: true }), "2026-11-20T08:00");
  await pickDateTime(dialog.page(), dialog.getByLabel("Resolved", { exact: true }), "2026-11-19T08:00");
  await submitThrice(dialog);
  await expect(dialog.getByText("resolvedAt cannot be earlier than startedAt")).toBeVisible();
  expect(posts).toHaveLength(1);
  await clearDay(dialog.getByLabel("Resolved", { exact: true }));
  await submitThrice(dialog);
  await expect(dialog).toBeHidden();
  expect(posts).toHaveLength(2);
  const outages = await api<{ area: string }[]>("GET", "/outages?limit=100");
  expect(outages.filter((outage) => outage.area === "B1 refused area")).toHaveLength(1);
});

test("B2: a failed option read offers Retry in the communication log and CX dialogs", async () => {
  let failed = 0;
  await care.route(`${API}/log-options*`, (route) => { if (route.request().method() === "GET") failed++; return unavailable(route); });
  await care.goto("/business-center");
  await care.getByRole("button", { name: "New communication log" }).click();
  const log = care.getByRole("dialog", { name: "New communication log" });
  await pickMaria(log);
  await expect(log.getByRole("alert").filter({ hasText: "Controlled read failure" })).toBeVisible();
  // A Retry that fails again keeps the error, and focus moves to the dialog rather than the page.
  // The query retries a 5xx twice (src/lib/query.tsx), so the Retry has failed once three more reads have.
  const before = failed;
  await log.getByRole("button", { name: "Retry" }).click();
  await expect.poll(() => failed).toBe(before + 3);
  await expect(log).toBeFocused();
  await expect(log.getByRole("alert").filter({ hasText: "Controlled read failure" })).toBeVisible();
  await care.unroute(`${API}/log-options*`);
  await log.getByRole("button", { name: "Retry" }).click();
  await expect(log.getByLabel("Channel", { exact: true }).locator("option", { hasText: "Inbound Call" })).toHaveCount(1);
  await expect(log.getByRole("button", { name: "Retry" })).toHaveCount(0);
  expect(await care.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true);
  await care.keyboard.press("Escape");

  await care.route(`${API}/log-options*`, unavailable);
  await care.goto("/business-center/cx");
  await care.getByRole("button", { name: "New CX log" }).click();
  const cx = care.getByRole("dialog", { name: "New CX log" });
  await pickMaria(cx);
  await expect(cx.getByRole("alert").filter({ hasText: "Controlled read failure" })).toBeVisible();
  await expect(cx.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await care.unroute(`${API}/log-options*`);
  await cx.getByRole("button", { name: "Retry" }).click();
  await cx.getByLabel("CX category").selectOption({ label: "FiberX - Active" });
  await expect(cx.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
  await care.keyboard.press("Escape");
});

test("B3: closing a business center dialog returns focus to its opener", async () => {
  for (const [route, opener] of [
    ["/business-center", "New communication log"],
    ["/business-center/cx", "New CX log"],
    ["/outages", "New outage"],
    ["/business-center/recoveries", "Record recovery"],
  ] as const) {
    await care.goto(route);
    const button = care.getByRole("button", { name: opener });
    await button.focus();
    await care.keyboard.press("Enter");
    await expect(care.getByRole("dialog")).toBeVisible();
    await care.keyboard.press("Escape");
    await expect(care.getByRole("dialog")).toBeHidden();
    await expect(button, `${route} Escape`).toBeFocused();
  }
  await care.goto("/business-center/inquiries");
  const inquiry = care.getByRole("button", { name: "New inquiry" });
  await inquiry.click();
  await care.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(inquiry).toBeFocused();
});

test("B3: a saved row that leaves its list returns focus to the list filter", async () => {
  await api("POST", "/outages", { type: "REPORTED", area: "B3 open area", startedAt: "2026-11-20T00:00:00.000Z" });
  await care.goto("/outages");
  const row = care.getByRole("row").filter({ hasText: "B3 open area" });
  await row.getByRole("button", { name: "Edit outage" }).click();
  const dialog = care.getByRole("dialog", { name: "Edit outage" });
  await pickDateTime(dialog.page(), dialog.getByLabel("Resolved", { exact: true }), "2026-11-20T09:00");
  // A slow list refresh: focus must not land on the row that is about to leave the Open list.
  await care.route(`${API}/outages?*`, async (route) => { await new Promise((done) => setTimeout(done, 800)); await route.fallback(); });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toHaveCount(0);
  await expect(care.getByLabel("Outage status")).toBeFocused();
  await care.unroute(`${API}/outages?*`);

  await care.goto("/business-center/surveys");
  await care.getByLabel("Survey type").selectOption("PRS");
  await care.getByRole("region", { name: "Eligible job orders" }).getByRole("row").filter({ hasText: "Jose Rizal" }).getByRole("button", { name: "Record survey" }).click();
  const survey = care.getByRole("dialog", { name: "Record PRS survey" });
  await survey.getByLabel("Call outcome").selectOption("BUSY_TONE");
  await survey.getByRole("button", { name: "Save", exact: true }).click();
  await expect(survey).toBeHidden();
  await expect(care.getByLabel("Survey type")).toBeFocused();
});

test("B1: a save that finishes after its dialog was dismissed does not close the next dialog", async () => {
  await care.goto("/outages");
  await care.getByRole("button", { name: "New outage" }).click();
  const first = care.getByRole("dialog", { name: "New outage" });
  await first.getByLabel("Affected area").fill("B1 dismissed while saving");
  await care.route(`${API}/outages?*`, async (route) => { await new Promise((done) => setTimeout(done, 2500)); await route.fallback(); });
  const saved = care.waitForResponse((response) => response.url() === `${API}/outages` && response.request().method() === "POST");
  await first.getByRole("button", { name: "Save", exact: true }).click();
  await saved;
  await care.keyboard.press("Escape");
  await expect(first).toBeHidden();
  await care.getByRole("button", { name: "New outage" }).click();
  const second = care.getByRole("dialog", { name: "New outage" });
  await second.getByLabel("Affected area").fill("B1 next draft");
  await care.waitForTimeout(3500); // past the delayed list refresh of the first save
  await expect(second).toBeVisible();
  await expect(second.getByLabel("Affected area")).toHaveValue("B1 next draft");
  await care.unroute(`${API}/outages?*`);
  await care.keyboard.press("Escape");
});

test("B4: a list Retry keeps focus in the list", async () => {
  await care.route(`${API}/inquiries?*`, unavailable);
  await care.goto("/business-center/inquiries");
  const retry = care.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();
  await care.unroute(`${API}/inquiries?*`);
  await retry.click();
  await expect(retry).toHaveCount(0);
  expect(await focused(care)).not.toBe("BODY");
  expect(await care.evaluate(() => !!document.activeElement?.closest("[data-slot=log-table]") || document.activeElement?.getAttribute("data-slot") === "log-table")).toBe(true);
});

test("B5: the longest business center dialogs fit 320 px without sideways scrolling", async ({ browser }) => {
  const phone = await signIn(browser, "care", { width: 320, height: 800 });
  try {
    await phone.goto("/business-center");
    const log = await openForJoLog(phone);
    await expect(log.getByRole("group", { name: "Job order for Dispatch" })).toBeVisible();
    expect(await log.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await phone.keyboard.press("Escape");

    await phone.goto("/business-center/surveys");
    await phone.getByLabel("Survey type").selectOption("PRS");
    await phone.getByRole("button", { name: "Record survey" }).first().click();
    const survey = phone.getByRole("dialog");
    await survey.getByLabel("Call outcome").selectOption("CONTACTED");
    await expect(survey.getByRole("group", { name: "Ratings (1–5)" }).getByRole("combobox")).toHaveCount(9);
    expect(await survey.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  } finally {
    await phone.context().close();
  }
});
