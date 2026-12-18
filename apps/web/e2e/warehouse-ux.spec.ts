import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { API, PASSWORD, WEB, captureFailures, resetAndSeed, signIn } from "./support";

// UI/UX 04E warehouse regressions (docs/superpowers/plans/2026-12-14-uiux-phase-04e-warehouse.md, W1–W9).
captureFailures();

const CORS = { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" };
const unavailable = (page: Page, path: RegExp) =>
  page.route((u) => u.origin === API && path.test(u.pathname), (r: Route) => (r.request().method() === "GET" ? r.fulfill({ status: 503, headers: CORS, json: { message: "Controlled read failure" } }) : r.fallback()));
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

async function call<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  const res = await fetch(API + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return (await res.json()) as T;
}
const tokenFor = async (login: string) => (await call<{ accessToken: string }>("POST", "/auth/login", undefined, { login, password: PASSWORD })).accessToken;

/** Submits a form three times before React can re-render. */
const triple = (form: Locator) => form.evaluate((f: HTMLFormElement) => { f.requestSubmit(); f.requestSubmit(); f.requestSubmit(); });
function counter(page: Page, method: string, path: RegExp) {
  const seen: string[] = [];
  page.on("request", (r) => r.method() === method && r.url().startsWith(API) && path.test(new URL(r.url()).pathname) && seen.push(r.url()));
  return seen;
}

let admin: Page;
let token: string;
let ids: { connector: string; main: string };

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  token = await tokenFor("inventory");
  const mats = await call<{ id: string; code: string }[]>("GET", "/materials", token);
  const locs = await call<{ id: string; name: string }[]>("GET", "/stock-locations", token);
  ids = { connector: mats.find((m) => m.code === "FC-SC-APC")!.id, main: locs.find((l) => l.name === "Main warehouse")!.id };
  // One tool declaration for the staff list.
  const tech = await tokenFor("tech");
  const tools = await call<{ id: string }[]>("GET", "/tools", token);
  const form = new FormData();
  form.set("category", "OSP");
  form.set("items", JSON.stringify([{ toolId: tools[0].id, good: 1 }]));
  form.append("files", new Blob([PDF], { type: "application/pdf" }), "evidence.pdf");
  expect((await fetch(`${API}/tool-declarations`, { method: "POST", headers: { Authorization: `Bearer ${tech}` }, body: form })).status).toBe(201);
  admin = await signIn(browser, "admin");
});

test.afterAll(async () => {
  await admin?.context().close();
});

const connectorAtMain = async () => (await call<{ quantity: number }[]>("GET", `/stock/balances?materialId=${ids.connector}&locationId=${ids.main}`, token))[0].quantity;
const connector = "FC-SC-APC · Fast connector, SC/APC";

test("W1 Adjust stock confirmed three times posts one adjustment", async () => {
  const before = await connectorAtMain();
  await admin.goto("/warehouse");
  const posts = counter(admin, "POST", /^\/stock-adjustments$/);
  await admin.getByRole("button", { name: "Adjust stock" }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByLabel("Material", { exact: true }).selectOption({ label: connector });
  await dialog.getByLabel("Location", { exact: true }).selectOption({ label: "Main warehouse" });
  await dialog.getByRole("spinbutton", { name: /^Change/ }).fill("1");
  await dialog.getByLabel("Reason", { exact: true }).fill("Count correction");
  await dialog.getByRole("button", { name: "Adjust stock" }).click();
  await dialog.getByRole("button", { name: "Confirm adjustment" }).waitFor();
  await triple(dialog.locator("form"));
  await expect(dialog).toBeHidden();
  await admin.waitForTimeout(500);
  expect(posts).toHaveLength(1);
  expect(await connectorAtMain()).toBe(before + 1);
});

test("W2 New delivery submitted three times saves one delivery, and a refused save can be resubmitted", async () => {
  const deliveries = async () => (await call<unknown[]>("GET", "/deliveries?limit=100", token)).length;
  const before = await deliveries();
  await admin.goto("/warehouse/deliveries/new");
  const posts = counter(admin, "POST", /^\/deliveries$/);
  // The first save is refused, as a duplicate serial would be.
  let refused = false;
  await admin.route(`${API}/deliveries`, (r) => {
    if (r.request().method() !== "POST" || refused) return r.fallback();
    refused = true;
    return r.fulfill({ status: 409, headers: CORS, json: { message: "Controlled refusal" } });
  });
  await admin.getByLabel("Location", { exact: true }).selectOption({ label: "Main warehouse" });
  await admin.getByLabel("Add material").selectOption({ label: connector });
  await admin.getByRole("spinbutton", { name: /^Quantity/ }).fill("2");
  const form = admin.locator("main form");
  await triple(form);
  await expect(admin.getByText("Controlled refusal")).toBeVisible();
  expect(posts).toHaveLength(1);
  await triple(form);
  await admin.waitForURL(/\/warehouse\/deliveries\?open=/);
  await admin.waitForTimeout(500);
  expect(posts).toHaveLength(2);
  expect(await deliveries()).toBe(before + 1);
});

test("W3 New transfer submitted three times posts one transfer", async () => {
  await admin.goto("/warehouse/transfers/new");
  const posts = counter(admin, "POST", /^\/transfers$/);
  await admin.getByLabel("From", { exact: true }).selectOption({ label: "Main warehouse" });
  await admin.getByLabel("To", { exact: true }).selectOption({ label: "Crew Alpha" });
  await admin.getByLabel("Remarks", { exact: true }).fill("Issue to crew");
  await admin.getByLabel("Add material").selectOption({ label: connector });
  await admin.getByRole("spinbutton", { name: /^Quantity/ }).fill("1");
  await admin.getByText(/^Available:/).waitFor();
  await triple(admin.locator("main form"));
  await admin.waitForURL(/\/warehouse\/movements/);
  await admin.waitForTimeout(500);
  expect(posts).toHaveLength(1);
});

test("W4 Setup fits 320 px and the selected Tools tab is on screen", async ({ browser }) => {
  const phone = await signIn(browser, "admin", { width: 320, height: 800 });
  await phone.goto("/warehouse/setup");
  const materials = phone.getByRole("tab", { name: "Materials" });
  await materials.click();
  await expect(materials).toBeFocused();
  for (const name of ["Units", "Categories", "Locations", "Tools"]) {
    await phone.keyboard.press("ArrowRight");
    await expect(phone.getByRole("tab", { name })).toBeFocused();
  }
  const tools = phone.getByRole("tab", { name: "Tools" });
  await expect(tools).toHaveAttribute("aria-selected", "true");
  await expect(tools).toBeFocused();
  const box = (await tools.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await phone.context().close();
});

test("W5 a failed reference read on New delivery is announced with Retry", async () => {
  await unavailable(admin, /^\/materials$/);
  await admin.goto("/warehouse/deliveries/new");
  const alert = admin.getByRole("alert").filter({ hasText: "Controlled read failure" });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await admin.unrouteAll({ behavior: "ignoreErrors" });
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(admin.getByLabel("Add material").locator("option", { hasText: "FC-SC-APC" })).toBeAttached();
  await expect(alert).toBeHidden();
  // Focus moves to the current Warehouse tab before Retry leaves the page (DESIGN-SYSTEM § 6 Read failure).
  await expect(admin.getByRole("navigation", { name: "Warehouse" }).getByRole("link", { name: "Deliveries" })).toBeFocused();
});

test("W5 Adjust stock shows a failed location read inside the dialog and stays disabled", async () => {
  await unavailable(admin, /^\/stock-locations$/);
  await admin.goto("/warehouse/movements");
  await admin.getByRole("button", { name: "Adjust stock" }).click();
  const dialog = admin.getByRole("dialog");
  const alert = dialog.getByRole("alert").filter({ hasText: "Controlled read failure" });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByRole("button", { name: "Adjust stock" })).toBeDisabled();
  await admin.unrouteAll({ behavior: "ignoreErrors" });
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(dialog.getByLabel("Location", { exact: true }).locator("option", { hasText: "Main warehouse" })).toBeAttached();
  await expect(dialog.getByLabel("Material", { exact: true })).toBeFocused();
  // Once the lists load the form can be completed again.
  await dialog.getByLabel("Material", { exact: true }).selectOption({ label: connector });
  await dialog.getByLabel("Location", { exact: true }).selectOption({ label: "Main warehouse" });
  await dialog.getByRole("spinbutton", { name: /^Change/ }).fill("1");
  await dialog.getByLabel("Reason", { exact: true }).fill("Count correction");
  await expect(dialog.getByRole("button", { name: "Adjust stock" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
});

test("W6 the Stock panel retries failed balances", async () => {
  await unavailable(admin, /^\/stock\/balances$/);
  await admin.goto("/warehouse");
  await admin.getByRole("button", { name: "ONU-HG8145" }).click();
  const panel = admin.getByRole("main").getByRole("complementary");
  await expect(panel.getByText("Could not load balances.")).toBeVisible({ timeout: 15_000 });
  await admin.unrouteAll({ behavior: "ignoreErrors" });
  await panel.getByRole("button", { name: "Retry" }).click();
  await expect(panel.locator("dt", { hasText: "Main warehouse" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "ONU-HG8145" })).toBeFocused();
});

test("W6 a failed technician list is announced with Retry", async () => {
  await unavailable(admin, /^\/tool-declarations\/technicians$/);
  await admin.goto("/warehouse/tool-declarations");
  const alert = admin.getByRole("alert").filter({ hasText: "Controlled read failure" });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await admin.unrouteAll({ behavior: "ignoreErrors" });
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(admin.getByLabel("Technician").locator("option")).not.toHaveCount(1);
  await expect(admin.getByLabel("Technician")).toBeFocused();
});

const PANELS = [
  { name: "Stock", route: "/warehouse", opener: (p: Page) => p.getByRole("button", { name: "ONU-HG8145" }) },
  { name: "Usage", route: "/warehouse/usage", opener: (p: Page) => p.locator("tbody tr").first().getByRole("button").first() },
  { name: "Tool declarations", route: "/warehouse/tool-declarations", opener: (p: Page) => p.locator("tbody tr").first().getByRole("button").first() },
];

for (const { name, route, opener } of PANELS) {
  test(`W7 ${name}: closing the detail returns focus to its row at 1440 and 390`, async ({ browser }) => {
    await admin.goto(route);
    const row = opener(admin);
    await row.click();
    const panel = admin.getByRole("main").getByRole("complementary");
    // Focus moves into the details on open.
    await expect.poll(() => panel.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(row).toBeFocused();

    const phone = await signIn(browser, "admin", { width: 390, height: 844 });
    await phone.goto(route);
    const phoneRow = opener(phone);
    await phoneRow.focus();
    await phone.keyboard.press("Enter");
    await expect(phone.getByRole("dialog")).toBeVisible();
    await phone.keyboard.press("Escape");
    await expect(phone.getByRole("dialog")).toBeHidden();
    await expect(phoneRow).toBeFocused();
    await phone.context().close();
  });
}

test("W7 Deliveries: closing the sheet returns focus to its row", async () => {
  await admin.goto("/warehouse/deliveries");
  const row = admin.locator("tbody tr").first().getByRole("button").first();
  await row.focus();
  await admin.keyboard.press("Enter");
  await expect(admin.getByRole("dialog")).toBeVisible();
  await admin.keyboard.press("Escape");
  await expect(admin.getByRole("dialog")).toBeHidden();
  await expect(row).toBeFocused();
});

test("W7 Deliveries: a sheet opened from a link returns focus to its row", async () => {
  const [latest] = await call<{ id: string }[]>("GET", "/deliveries?limit=1", token);
  await admin.goto(`/warehouse/deliveries?open=${latest.id}`);
  await expect(admin.getByRole("dialog")).toBeVisible();
  await admin.keyboard.press("Escape");
  await expect(admin.getByRole("dialog")).toBeHidden();
  await expect(admin.locator("tbody tr").first().getByRole("button").first()).toBeFocused();
});

test("W7 Stock: closing a material that the search has hidden focuses the search", async () => {
  await admin.goto("/warehouse");
  await admin.getByRole("button", { name: "ONU-HG8145" }).click();
  const search = admin.getByLabel("Search materials");
  await search.fill("FC-");
  await expect(admin.getByRole("button", { name: "ONU-HG8145" })).toHaveCount(0);
  await admin.getByRole("main").getByRole("complementary").getByRole("button", { name: "Close" }).click();
  await expect(search).toBeFocused();
});

test("W8 removing a delivery document is confirmed, sent once and read back", async () => {
  await admin.goto("/warehouse/deliveries");
  await admin.locator("tbody tr").first().getByRole("button").first().click();
  const sheet = admin.getByRole("dialog");
  const chooser = admin.waitForEvent("filechooser");
  await sheet.getByRole("button", { name: "Upload" }).click();
  await (await chooser).setFiles({ name: "receipt.pdf", mimeType: "application/pdf", buffer: PDF });
  const remove = sheet.getByRole("button", { name: "Remove receipt.pdf" });
  await remove.click();
  const confirm = admin.getByRole("alertdialog");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(remove).toBeFocused();
  await expect(sheet.getByText("receipt.pdf")).toBeVisible();

  const deletes = counter(admin, "DELETE", /\/files\//);
  await remove.click();
  // A slow read-back must not leave focus on the removed file's button.
  await admin.route((u) => u.origin === API && /^\/deliveries\/[^/]+$/.test(u.pathname), async (r) => {
    if (r.request().method() === "GET") await new Promise((done) => setTimeout(done, 800));
    await r.fallback();
  });
  await confirm.getByRole("button", { name: "Remove" }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); b.click(); });
  await expect(confirm).toBeHidden();
  await expect(sheet.getByText("receipt.pdf")).toBeHidden();
  await expect(sheet.getByRole("heading", { name: "Documents" })).toBeFocused();
  await admin.unrouteAll({ behavior: "ignoreErrors" });
  expect(deletes).toHaveLength(1);
  const id = new URL(admin.url()).searchParams.get("open");
  expect((await call<{ files: unknown[] }>("GET", `/deliveries/${id}`, token)).files).toHaveLength(0);
});

test("W9 Setup create submitted three times posts once", async () => {
  await admin.goto("/warehouse/setup");
  await admin.getByRole("tab", { name: "Units" }).click();
  const posts = counter(admin, "POST", /^\/units$/);
  await admin.getByRole("button", { name: "New unit" }).click();
  await admin.getByRole("dialog").getByLabel("Name", { exact: true }).fill("box");
  await triple(admin.getByRole("dialog").locator("form"));
  await expect(admin.getByRole("dialog")).toBeHidden();
  await admin.waitForTimeout(500);
  expect(posts).toHaveLength(1);
});

test("W9 Undo usage submitted three times posts once", async () => {
  await admin.goto("/warehouse/usage");
  await admin.locator("tbody tr").first().getByRole("button").first().click();
  await admin.getByRole("button", { name: "Undo usage" }).click();
  const confirm = admin.getByRole("alertdialog");
  await confirm.getByLabel("Reason").fill("Encoded twice");
  const posts = counter(admin, "POST", /\/usage\/reverse$/);
  await triple(confirm.locator("form"));
  await expect(confirm).toBeHidden();
  await admin.waitForTimeout(500);
  expect(posts).toHaveLength(1);
});
