import { expect, test, type Page, type Route } from "@playwright/test";
import { API, WEB, apiCall, captureFailures, counter, pickDay, resetAndSeed, signIn, tokenFor, triple, warehouseTab } from "./support";

// Warehouse Overview and the reorder level in Setup (decision 0015). Every test makes its own materials and job orders through the API.
test.describe.configure({ mode: "serial" });
captureFailures();

const CORS = { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" };
const SCHEMES = ["light", "dark"] as const;
const OVERVIEW = "/warehouse/overview";
const SECTIONS = ["Low and zero stock", "Stock by location", "Usage this period", "Open exceptions"];

let staff: Page;
let tokens: { inv: string; disp: string; admin: string };
let tz: string;
let main: { id: string; name: string };
let crewLoc: { id: string; name: string };
let crewId: string;
let unit: { id: string; name: string };

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  tokens = { inv: await tokenFor("inventory"), disp: await tokenFor("dispatch"), admin: await tokenFor("admin") };
  const locations = await apiCall<{ id: string; name: string }[]>("GET", "/stock-locations", tokens.inv);
  main = locations.find((l) => l.name === "Main warehouse")!;
  crewLoc = locations.find((l) => l.name === "Crew Alpha")!;
  crewId = (await apiCall<{ id: string; name: string }[]>("GET", "/crews", tokens.disp)).find((c) => c.name === "Crew Alpha")!.id;
  [unit] = await apiCall<{ id: string; name: string }[]>("GET", "/units", tokens.inv);
  tz = (await apiCall<{ tenant: { timezone: string } }>("GET", "/auth/me", tokens.inv)).tenant.timezone;
  staff = await signIn(browser, "inventory");
});
test.afterAll(async () => {
  await staff?.context().close();
});

// Calendar days in the tenant's timezone, never a literal date.
const todayIn = () => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
const prevMonthFirst = (day: string) => {
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
};
const dayAfter = (day: string) => new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);

const sectionTable = (p: Page, title: string) => p.getByRole("table", { name: title });
const rowOf = (p: Page, title: string, text: string) => sectionTable(p, title).getByRole("row").filter({ hasText: text });
const href = async (link: ReturnType<Page["locator"]>) => new URL((await link.getAttribute("href"))!, WEB);

/** A low-stock material (level above its stock), and one that is Zero after its only delivery went to a crew and was used. */
async function fixture(tag: string) {
  const code = (suffix: string) => `OVW-${tag}-${suffix}`.toUpperCase();
  const material = (suffix: string) => apiCall<{ id: string }>("POST", "/materials", tokens.inv, { code: code(suffix), description: `Overview ${tag} ${suffix}`, kind: "BULK", unitId: unit.id });
  const low = await material("low");
  await apiCall("PATCH", `/materials/${low.id}`, tokens.inv, { reorderLevel: 25 });
  const used = await material("used");
  const day = todayIn();
  await apiCall("POST", "/deliveries", tokens.inv, { locationId: main.id, deliveryDate: day, items: [{ materialId: used.id, quantity: 10 }] });
  await apiCall("POST", "/transfers", tokens.inv, { fromLocationId: main.id, toLocationId: crewLoc.id, remarks: `Overview ${tag}`, items: [{ materialId: used.id, quantity: 10 }] });
  const customer = await apiCall<{ id: string }>("POST", "/customers", tokens.admin, { firstName: "Ovw", lastName: tag });
  const resolve = async (type: string) => {
    const jo = await apiCall<{ id: string; joNumber: string }>("POST", "/job-orders", tokens.disp, { type, customerId: customer.id });
    const dispatched = await apiCall<{ openDispatchId: string }>("POST", `/job-orders/${jo.id}/transitions`, tokens.disp, { to: "DISPATCHED", crewId });
    await apiCall("POST", `/job-orders/${jo.id}/transitions`, tokens.disp, { to: "RESOLVED", accountNumber: `ACC-OVW-${tag}`, expectedDispatchId: dispatched.openDispatchId });
    return jo;
  };
  const repair = await resolve("REPAIR");
  expect(await apiCall("POST", `/job-orders/${repair.id}/usage`, tokens.disp, { items: [{ materialId: used.id, quantity: 3 }] })).toMatchObject({ id: expect.any(String) });
  const pullOut = await resolve("MODEM_PULL_OUT");
  return { low: { id: low.id, code: code("low") }, used: { id: used.id, code: code("used") }, pullOutJo: pullOut.joNumber };
}

for (const scheme of SCHEMES) {
  const shot = (name: string) => staff.screenshot({ path: test.info().outputPath(`${name}-${scheme}.png`), fullPage: true });

  test(`Overview: four sections, linked rows, state in text (${scheme})`, async () => {
    await staff.emulateMedia({ colorScheme: scheme });
    const f = await fixture(`main-${scheme}`);
    await staff.goto(OVERVIEW);

    // The tab sits right before Stock; Setup stays first.
    const tabs = staff.getByRole("navigation", { name: "Warehouse" }).getByRole("link");
    await expect(tabs).toHaveText(["Setup", "Overview", "Stock", "Serials & reels", "Deliveries", "Transfers", "Movements", "Usage", "Recoveries", "Tool declarations"]);
    await expect(warehouseTab(staff, "Overview")).toHaveAttribute("aria-current", "page");
    await expect(staff.getByRole("heading", { level: 1 })).toHaveText("Overview");
    for (const title of SECTIONS) await expect(sectionTable(staff, title)).toBeVisible();

    // Low and zero stock: text state badges, rows link to the material's movements.
    const low = rowOf(staff, "Low and zero stock", f.low.code);
    await expect(low).toContainText("Low");
    await expect(low).toContainText(`25 ${unit.name}`);
    expect((await href(low.getByRole("link"))).searchParams.get("materialId")).toBe(f.low.id);
    expect((await href(low.getByRole("link"))).pathname).toBe("/warehouse/movements");
    const zero = rowOf(staff, "Low and zero stock", f.used.code);
    await expect(zero).toContainText("Zero");
    expect((await href(zero.getByRole("link"))).searchParams.get("materialId")).toBe(f.used.id);

    // Stock by location: the crew holds the units the warehouse delivered.
    // One row per unit the location holds.
    const crew = rowOf(staff, "Stock by location", crewLoc.name).first();
    expect((await href(crew.getByRole("link"))).pathname).toBe("/warehouse/movements");
    expect((await href(crew.getByRole("link"))).searchParams.get("locationId")).toBe(crewLoc.id);
    await expect(rowOf(staff, "Stock by location", main.name).first()).toBeVisible();

    // Usage this period: the range travels with the link.
    const range = { from: `${todayIn().slice(0, 7)}-01`, to: todayIn() };
    const usage = rowOf(staff, "Usage this period", f.used.code);
    // Seed: the crew is Crew Alpha (its stock location carries the same name).
    await expect(usage).toContainText("Crew Alpha");
    await expect(usage).toContainText(`3 ${unit.name}`);
    const usageLink = await href(usage.getByRole("link"));
    expect(usageLink.pathname).toBe("/warehouse/usage");
    expect(Object.fromEntries(usageLink.searchParams)).toEqual({ materialId: f.used.id, ...range });

    // Open exceptions: the unreceived pull-out links to Usage filtered by its job order number.
    const exception = rowOf(staff, "Open exceptions", f.pullOutJo);
    await expect(exception).toContainText("Pull-out not received");
    const exceptionLink = await href(exception.getByRole("link"));
    expect(exceptionLink.pathname).toBe("/warehouse/usage");
    expect(exceptionLink.searchParams.get("q")).toBe(f.pullOutJo);

    // Tables and plain counts only.
    await expect(staff.getByRole("main").locator("canvas, svg[role=img]")).toHaveCount(0);
    await shot("overview");

    await low.getByRole("link").click();
    await expect(staff).toHaveURL(new RegExp(`/warehouse/movements\\?materialId=${f.low.id}`));
    await staff.goto(OVERVIEW);
    await exception.getByRole("link").click();
    await expect(staff).toHaveURL(new RegExp(`/warehouse/usage\\?q=${f.pullOutJo}`));
  });
}

test("Overview: Tab reaches Apply range then every link in order, with a visible focus ring", async () => {
  await staff.emulateMedia({ colorScheme: "light" });
  await fixture("keys");
  await staff.goto(OVERVIEW);
  await expect(sectionTable(staff, SECTIONS[0])).toBeVisible();
  const links = staff.getByRole("main").locator("table a[href]");
  const expected = await links.evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).getAttribute("href")));
  expect(expected.length).toBeGreaterThan(3);

  await staff.getByLabel("From", { exact: true }).focus();
  await staff.keyboard.press("Tab");
  await expect(staff.getByLabel("To", { exact: true })).toBeFocused();
  await staff.keyboard.press("Tab");
  await expect(staff.getByRole("button", { name: "Apply range" })).toBeFocused();

  const seen: string[] = [];
  for (let i = 0; i < expected.length; i++) {
    await staff.keyboard.press("Tab");
    const focused = staff.locator("main table a:focus");
    await expect(focused).toHaveCount(1);
    seen.push((await focused.getAttribute("href"))!);
    expect(await focused.evaluate((el) => getComputedStyle(el).boxShadow), `focus ring on ${seen.at(-1)}`).not.toBe("none");
  }
  expect(seen).toEqual(expected);
});

test("Overview: period, inverted range and a range with no usage", async () => {
  await staff.emulateMedia({ colorScheme: "light" });
  const f = await fixture("period");
  const reads = counter(staff, "GET", /^\/dashboards\/warehouse$/);
  await staff.goto(OVERVIEW);
  await expect(rowOf(staff, "Usage this period", f.used.code)).toBeVisible();
  const settled = reads.length;

  // From after To: the message, and nothing is fetched.
  await pickDay(staff, staff.getByLabel("From", { exact: true }), dayAfter(todayIn()));
  await staff.getByRole("button", { name: "Apply range" }).click();
  await expect(staff.getByRole("main").getByRole("alert")).toContainText("Choose an end date on or after the start date.");
  expect(reads).toHaveLength(settled);

  // A past month's first day to the same day: no usage then. The request carries the range.
  const past = prevMonthFirst(todayIn());
  await pickDay(staff, staff.getByLabel("From", { exact: true }), past);
  await pickDay(staff, staff.getByLabel("To", { exact: true }), past);
  const response = staff.waitForResponse((r) => {
    const url = new URL(r.url());
    return url.pathname === "/dashboards/warehouse" && url.searchParams.get("from") === past && url.searchParams.get("to") === past;
  });
  await staff.getByRole("button", { name: "Apply range" }).click();
  expect((await response).ok()).toBe(true);
  await expect(staff.getByRole("main").getByRole("alert")).toHaveCount(0);
  await expect(sectionTable(staff, "Usage this period")).toContainText("No data for this period.");
  // Stock and exceptions are current state, not the period.
  await expect(rowOf(staff, "Low and zero stock", f.low.code)).toBeVisible();
  await expect(rowOf(staff, "Open exceptions", f.pullOutJo)).toBeVisible();
});

test("Overview: nothing to show says so in each table", async () => {
  await staff.emulateMedia({ colorScheme: "light" });
  const day = todayIn();
  const empty = { from: day, to: day, lowStock: [], byLocation: [], usage: [], exceptions: { unreceivedPullOuts: [], swapsMissingProvenance: [] } };
  const handler = (route: Route) => (route.request().method() === "GET" ? route.fulfill({ status: 200, headers: CORS, json: empty }) : route.fallback());
  try {
    await staff.route((u) => u.origin === API && u.pathname === "/dashboards/warehouse", handler);
    await staff.goto(OVERVIEW);
    await expect(sectionTable(staff, "Usage this period")).toContainText("No data for this period.");
    await expect(sectionTable(staff, "Open exceptions")).toContainText("Nothing needs attention.");
    await expect(sectionTable(staff, "Low and zero stock")).toContainText("Nothing needs attention.");
    await expect(sectionTable(staff, "Stock by location")).toContainText("No stock on hand.");
  } finally {
    await staff.unrouteAll({ behavior: "ignoreErrors" });
  }
});

for (const scheme of SCHEMES) {
  test(`Overview: a failed read shows Retry, focus returns to the tab, then the data renders (${scheme})`, async () => {
    await staff.emulateMedia({ colorScheme: scheme });
    const f = await fixture(`retry-${scheme}`);
    try {
      await staff.route((u) => u.origin === API && u.pathname === "/dashboards/warehouse", (r: Route) => (r.request().method() === "GET" ? r.fulfill({ status: 503, headers: CORS, json: { message: "Controlled read failure" } }) : r.fallback()));
      await staff.goto(OVERVIEW);
      const alert = staff.getByRole("alert").filter({ hasText: "Controlled read failure" });
      await expect(alert).toBeVisible({ timeout: 15_000 });
      await staff.screenshot({ path: test.info().outputPath(`overview-error-${scheme}.png`), fullPage: true });
      await staff.unrouteAll({ behavior: "ignoreErrors" });
      await alert.getByRole("button", { name: "Retry" }).click();
      await expect(rowOf(staff, "Low and zero stock", f.low.code)).toBeVisible();
      await expect(alert).toBeHidden();
      // Retry disappears with the error: focus went to the current Warehouse tab first.
      await expect(warehouseTab(staff, "Overview")).toBeFocused();
    } finally {
      await staff.unrouteAll({ behavior: "ignoreErrors" });
    }
  });
}

test("Overview at 390 px: tables scroll inside their own box, the page does not", async ({ browser }) => {
  await fixture("phone");
  const phone = await signIn(browser, "inventory", { width: 390, height: 844 });
  try {
    for (const scheme of SCHEMES) {
      await phone.emulateMedia({ colorScheme: scheme });
      await phone.goto(OVERVIEW);
      for (const title of SECTIONS) await expect(sectionTable(phone, title)).toBeVisible();
      expect(await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      // A table wider than its card is a focusable, labelled scroll region; none is wider than the viewport.
      const regions = phone.getByRole("main").getByRole("region", { name: /table$/ });
      expect(await regions.count()).toBeGreaterThan(0);
      for (const box of await regions.evaluateAll((all) => all.map((el) => el.getBoundingClientRect().right))) expect(box).toBeLessThanOrEqual(390);
      await phone.screenshot({ path: test.info().outputPath(`overview-390-${scheme}.png`), fullPage: true });
    }
  } finally {
    await phone.context().close();
  }
});

test("Overview: dispatch sees it; Reports off hides the tab and the URL; Usage off hides its two tables", async ({ browser, request }) => {
  const dispatch = await signIn(browser, "dispatch");
  const restrict = (module: string, restricted: boolean) =>
    request.put(`${API}/role-restrictions`, { headers: { Authorization: `Bearer ${tokens.admin}` }, data: { role: "DISPATCH", module, restricted } });
  try {
    await dispatch.goto("/warehouse");
    await expect(warehouseTab(dispatch, "Overview")).toBeVisible();
    await dispatch.goto(OVERVIEW);
    for (const title of SECTIONS) await expect(sectionTable(dispatch, title)).toBeVisible();

    expect((await restrict("USAGE", true)).ok()).toBe(true);
    await dispatch.reload();
    await expect(sectionTable(dispatch, "Low and zero stock")).toBeVisible();
    await expect(sectionTable(dispatch, "Stock by location")).toBeVisible();
    await expect(sectionTable(dispatch, "Usage this period")).toHaveCount(0);
    await expect(sectionTable(dispatch, "Open exceptions")).toHaveCount(0);
    expect((await restrict("USAGE", false)).ok()).toBe(true);

    expect((await restrict("REPORTS", true)).ok()).toBe(true);
    await dispatch.goto("/warehouse");
    await expect(warehouseTab(dispatch, "Stock")).toBeVisible();
    await expect(warehouseTab(dispatch, "Overview")).toHaveCount(0);
    await dispatch.goto(OVERVIEW);
    await expect(dispatch.getByRole("heading", { level: 1 })).toHaveText("Access denied");
  } finally {
    await restrict("USAGE", false);
    await restrict("REPORTS", false);
    await dispatch.context().close();
  }
});

test("Setup: reorder level is saved once, shows in the table and Overview, and clearing it sends null", async () => {
  await staff.emulateMedia({ colorScheme: "light" });
  const code = "OVW-SETUP-1";
  const created = await apiCall<{ id: string }>("POST", "/materials", tokens.inv, { code, description: "Overview setup", kind: "BULK", unitId: unit.id });
  const level = async () => (await apiCall<{ id: string; reorderLevel: number | null }[]>("GET", "/materials", tokens.inv)).find((m) => m.id === created.id)!.reorderLevel;
  const patches: Record<string, unknown>[] = [];
  const onRequest = (r: { method(): string; url(): string; postDataJSON(): Record<string, unknown> }) => {
    if (r.method() === "PATCH" && new URL(r.url()).pathname === `/materials/${created.id}`) patches.push(r.postDataJSON());
  };
  staff.on("request", onRequest);
  try {
    await staff.goto("/warehouse/setup");
    await staff.getByRole("columnheader", { name: "Reorder level" }).waitFor();
    const dialog = staff.getByRole("dialog");
    const edit = async () => {
      await staff.getByRole("button", { name: `Edit ${code}` }).click();
      await expect(dialog.getByLabel("Reorder level")).toBeVisible();
    };

    await edit();
    await expect(dialog).toContainText("In the material's own unit (meters for reels). Warehouses only.");
    await dialog.getByLabel("Reorder level").fill("abc");
    await expect(dialog.getByText("Enter a whole number, 0 or more.")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Save changes" })).toHaveAttribute("aria-disabled", "true");
    await dialog.getByLabel("Reorder level").fill("25");
    await expect(dialog.getByText("Enter a whole number, 0 or more.")).toHaveCount(0);
    await triple(dialog.locator("form"));
    await expect(dialog).toBeHidden();
    expect(patches).toHaveLength(1);
    expect(patches[0]).toMatchObject({ reorderLevel: 25 });
    expect(await level()).toBe(25);
    await expect(staff.getByRole("row", { name: new RegExp(code) })).toContainText("25");

    await staff.goto(OVERVIEW);
    const row = rowOf(staff, "Low and zero stock", code);
    await expect(row).toContainText("Low");
    await expect(row).toContainText(`25 ${unit.name}`);

    await staff.goto("/warehouse/setup");
    await edit();
    await expect(dialog.getByLabel("Reorder level")).toHaveValue("25");
    await dialog.getByLabel("Reorder level").fill("");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();
    expect(patches).toHaveLength(2);
    // A cleared level reaches the API as null, not as a missing field.
    expect(patches[1]).toHaveProperty("reorderLevel", null);
    expect(await level()).toBeNull();
    await staff.goto(OVERVIEW);
    await expect(sectionTable(staff, "Low and zero stock")).toBeVisible();
    await expect(rowOf(staff, "Low and zero stock", code)).toHaveCount(0);
  } finally {
    staff.off("request", onRequest);
  }
});

test("Setup: other forms keep omitting a blank number (Tools)", async () => {
  await staff.emulateMedia({ colorScheme: "light" });
  const [tool] = await apiCall<{ id: string; name: string; totalQty: number }[]>("GET", "/tools", tokens.inv);
  const bodies: Record<string, unknown>[] = [];
  const onRequest = (r: { method(): string; url(): string; postDataJSON(): Record<string, unknown> }) => {
    if (r.method() === "PATCH" && new URL(r.url()).pathname === `/tools/${tool.id}`) bodies.push(r.postDataJSON());
  };
  staff.on("request", onRequest);
  try {
    await staff.goto("/warehouse/setup");
    await staff.getByRole("tab", { name: "Tools" }).click();
    await staff.getByRole("button", { name: `Edit ${tool.name}` }).click();
    const dialog = staff.getByRole("dialog");
    await dialog.getByLabel("Total").fill("");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toHaveProperty("totalQty");
    expect((await apiCall<{ id: string; totalQty: number }[]>("GET", "/tools", tokens.inv)).find((t) => t.id === tool.id)!.totalQty).toBe(tool.totalQty);
  } finally {
    staff.off("request", onRequest);
  }
});
