import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import path from "node:path";
import { API, PASSWORD, WEB, captureFailures, pickDay, resetAndSeed, signIn } from "./support";

// UI/UX Phase 04G regressions (docs/superpowers/plans/2026-12-15-uiux-phase-04g-collections-reporting.md).
captureFailures();

const CORS = { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" };
const png = { name: "receipt.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489", "hex") };
const csv = { name: "c4g.csv", mimeType: "text/csv", buffer: Buffer.from("AcctNo,Receipt No,Cash,SUBSCRIBERNAME\n4001,OR-4G,500.00,Probe Subscriber\n") };

const tokens: Record<string, string> = {};
let care: Page;
let admin: Page;

async function api<T>(user: string, method: string, path: string, data?: object): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method, headers: { Authorization: `Bearer ${tokens[user]}`, "content-type": "application/json" }, body: data && JSON.stringify(data),
  });
  expect(response.ok, `${method} ${path}`).toBeTruthy();
  return (response.status === 204 ? undefined : response.json()) as Promise<T>;
}

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  for (const user of ["admin", "care"]) {
    const login = await fetch(`${API}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: user, password: PASSWORD }) });
    tokens[user] = (await login.json()).accessToken;
  }
  for (const option of [{ kind: "PAYMENT_TYPE", name: "Cash" }, { kind: "BANK", name: "BDO" }]) await api("admin", "POST", "/log-options", option);
  care = await signIn(browser, "care");
  admin = await signIn(browser, "admin");
});

test.afterAll(async () => {
  await care?.context().close();
  await admin?.context().close();
});

function requests(page: Page, method: string, path: string | RegExp) {
  const sent: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (request.method() === method && url.origin === API && (typeof path === "string" ? url.pathname === path : path.test(url.pathname))) sent.push(url.pathname);
  });
  return sent;
}

/** GETs to `path` answer 503 until `restore` is called; `failed()` counts them. */
async function failReads(page: Page, path: string | RegExp) {
  let failed = 0;
  const match = (url: URL) => url.origin === API && (typeof path === "string" ? url.pathname === path : path.test(url.pathname));
  const handler = (route: Route) => {
    if (route.request().method() !== "GET") return route.fallback();
    failed++;
    return route.fulfill({ status: 503, headers: CORS, json: { message: "Controlled read failure" } });
  };
  await page.route(match, handler);
  return { failed: () => failed, restore: () => page.unroute(match, handler) };
}

async function submitThrice(form: Locator) {
  await form.evaluate((element: HTMLFormElement) => { element.requestSubmit(); element.requestSubmit(); element.requestSubmit(); });
}

async function clickThrice(button: Locator) {
  await button.evaluate((element: HTMLButtonElement) => { element.click(); element.click(); element.click(); });
}

async function openDay(page: Page, day: string) {
  await page.goto("/collections/reconciliation");
  await pickDay(page, "Collection day", day);
}

const focusedText = (page: Page) => page.evaluate(() => document.activeElement === document.body ? "BODY" : document.activeElement?.textContent?.trim());

test("C1: reconciliation save, evidence and Verify send one request each", async () => {
  const day = "2026-11-21";
  await openDay(care, day);
  await care.getByLabel("Manual total (PHP)").fill("100.00");
  const puts = requests(care, "PUT", `/collection-days/${day}`);
  await submitThrice(care.locator("form").filter({ has: care.getByRole("button", { name: "Save reconciliation" }) }));
  await expect(care.getByRole("button", { name: "Verify", exact: true })).toBeEnabled();
  expect(puts).toHaveLength(1);
  // The saved form remounts with Save disabled, so focus returns to the field that was saved.
  await expect(care.getByLabel("Manual total (PHP)")).toBeFocused();

  await care.getByLabel("Evidence file").setInputFiles(png);
  const uploads = requests(care, "POST", `/collection-days/${day}/files`);
  await submitThrice(care.locator("form").filter({ has: care.getByLabel("Evidence file") }));
  await expect(care.getByRole("button", { name: "receipt.png" })).toHaveCount(1);
  await care.waitForTimeout(500);
  expect(uploads).toHaveLength(1);
  await expect(care.getByLabel("Evidence file")).toBeFocused();
  expect((await api<{ files: unknown[] }>("admin", "GET", `/collection-days/${day}`)).files).toHaveLength(1);

  const verifies = requests(care, "POST", `/collection-days/${day}/verify`);
  await clickThrice(care.getByRole("button", { name: "Verify", exact: true }));
  await expect(care.getByText("A different user must approve this day.")).toBeVisible();
  expect(verifies).toHaveLength(1);
  await expect(care.getByRole("main").getByRole("alert")).toHaveCount(0);
  // C4: the clicked button is gone, so focus goes to the Sign-off heading rather than the page.
  await expect(care.getByRole("heading", { name: "Sign-off" })).toBeFocused();
});

test("C1: an IBAS import and an Excel report are requested once per submit", async () => {
  await care.goto("/collections/ibas");
  await pickDay(care, "Collection day", "2026-11-21");
  await care.getByLabel("IBAS file (CSV or Excel)").setInputFiles(csv);
  const imports = requests(care, "POST", "/ibas-imports");
  await submitThrice(care.locator("form").filter({ has: care.getByLabel("IBAS file (CSV or Excel)") }));
  await expect(care.getByText("Imported 1 · Skipped 0 duplicates", { exact: true })).toBeVisible();
  await care.waitForTimeout(500);
  expect(imports).toHaveLength(1);
  expect(await api<unknown[]>("admin", "GET", "/ibas-imports")).toHaveLength(1);

  await admin.goto("/reports");
  await admin.getByLabel("Report type").selectOption("stock_balances");
  const queued = requests(admin, "POST", "/reports");
  await submitThrice(admin.locator("form").filter({ has: admin.getByRole("button", { name: "Generate Excel" }) }));
  const row = admin.getByRole("row", { name: /Stock balances/ });
  await expect(row).toHaveCount(1);
  await admin.waitForTimeout(500);
  expect(queued).toHaveLength(1);
  expect(await api<unknown[]>("admin", "GET", "/reports")).toHaveLength(1);
  // C5 (WCAG 2.5.3): the accessible name contains the visible label.
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 20_000 });
  await expect(row.getByRole("button", { name: "Download Stock balances (now) Excel", exact: true })).toBeVisible();
});

test("the IBAS form takes an Excel file by keyboard, explains a refused one and keeps focus, in light and dark", async () => {
  const field = care.getByLabel("IBAS file (CSV or Excel)");
  const submit = care.getByRole("button", { name: "Import file" });
  await care.goto("/collections/ibas");
  await pickDay(care, "Collection day", "2026-11-18");
  await expect(field).toHaveAttribute("accept", /\.xlsx/);

  await field.setInputFiles({ name: "renamed.xlsx", mimeType: "application/octet-stream", buffer: csv.buffer });
  await field.focus();
  await care.keyboard.press("Tab");
  await expect(submit).toBeFocused();
  await care.keyboard.press("Enter");
  await expect(care.getByRole("main").getByRole("alert")).toContainText("File type not accepted");
  await expect(field).toBeFocused();
  for (const colorScheme of ["light", "dark"] as const) {
    await care.emulateMedia({ colorScheme });
    await care.screenshot({ path: test.info().outputPath(`ibas-refused-${colorScheme}.png`), fullPage: true });
  }

  await field.setInputFiles(path.join(__dirname, "fixtures/ibas.xlsx"));
  await submit.focus();
  await care.keyboard.press("Enter");
  await expect(care.getByText("Imported 1 · Skipped 0 duplicates", { exact: true })).toBeVisible();
  await expect(care.getByRole("main").getByRole("alert")).toHaveCount(0);
  await expect(care.getByRole("row").filter({ hasText: "Excel Subscriber" })).toHaveCount(1);
  await expect(field).toBeFocused();
  for (const colorScheme of ["dark", "light"] as const) {
    await care.emulateMedia({ colorScheme });
    await care.screenshot({ path: test.info().outputPath(`ibas-imported-${colorScheme}.png`), fullPage: true });
  }
});

test("warehouse staff generate the inventory summary and the declaration reports, in light and dark", async ({ browser }) => {
  const inventory = await signIn(browser, "inventory");
  try {
    await inventory.goto("/reports");
    const type = inventory.getByLabel("Report type");
    const reports = [
      { value: "inventory_summary", title: "Inventory summary (now)", dated: false },
      { value: "tool_declarations", title: "Tool declarations", dated: true },
      { value: "declaration_summary", title: "Declaration summary", dated: true },
    ];
    for (const { value, title, dated } of reports) {
      await type.focus();
      await type.selectOption({ label: title });
      await expect(inventory.getByLabel("From", { exact: true })).toHaveCount(dated ? 1 : 0);
      if (dated) await inventory.getByRole("button", { name: "Generate Excel" }).focus();
      else await inventory.keyboard.press("Tab");
      await expect(inventory.getByRole("button", { name: "Generate Excel" })).toBeFocused();
      await inventory.keyboard.press("Enter");
      const row = inventory.getByRole("row", { name: new RegExp(`^${title.replace(/[()]/g, "\\$&")}`) });
      await expect(row.getByText("Ready")).toBeVisible({ timeout: 20_000 });
      const download = inventory.waitForEvent("download");
      await row.getByRole("button", { name: `Download ${title} Excel`, exact: true }).click();
      expect((await download).suggestedFilename()).toMatch(new RegExp(`^${value}-.*\\.xlsx$`));
    }
    for (const colorScheme of ["light", "dark"] as const) {
      await inventory.emulateMedia({ colorScheme });
      await inventory.screenshot({ path: test.info().outputPath(`reports-${colorScheme}.png`), fullPage: true });
    }
  } finally {
    await inventory.context().close();
  }
});

test("C2: approving a collection day asks for confirmation", async () => {
  const day = "2026-11-22";
  await api("care", "PUT", `/collection-days/${day}`, { manualTotal: "0.00", notes: null });
  await api("care", "POST", `/collection-days/${day}/verify`);
  await openDay(admin, day);
  const approves = requests(admin, "POST", `/collection-days/${day}/approve`);
  const approve = admin.getByRole("button", { name: "Approve", exact: true });
  await approve.focus();
  await admin.keyboard.press("Enter");
  const confirm = admin.getByRole("alertdialog", { name: /Approve/ });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toBeHidden();
  await expect(approve).toBeFocused();
  expect(approves).toHaveLength(0);

  await approve.click();
  await clickThrice(confirm.getByRole("button", { name: "Approve day" }));
  await expect(admin.getByText("Approved · locked")).toBeVisible();
  await expect(confirm).toBeHidden();
  expect(approves).toHaveLength(1);
  await expect(admin.getByRole("main").getByRole("alert")).toHaveCount(0);
  await expect(admin.getByRole("heading", { name: "Sign-off" })).toBeFocused();
});

test("C4: a refused evidence upload shows the server's message and keeps focus on Evidence file", async () => {
  await openDay(care, "2026-11-26");
  await care.getByLabel("Manual total (PHP)").fill("0.00");
  await care.getByRole("button", { name: "Save reconciliation" }).click();
  await expect(care.getByRole("button", { name: "Verify", exact: true })).toBeEnabled();
  await care.getByLabel("Evidence file").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not an image") });
  const refused = care.waitForResponse((response) => response.url().includes("/collection-days/2026-11-26/files") && response.request().method() === "POST");
  await care.getByRole("button", { name: "Attach evidence" }).click();
  expect((await refused).status()).toBe(400);
  await expect(care.getByRole("main").getByRole("alert")).toContainText("Only JPEG, PNG or PDF files are accepted");
  await expect(care.getByLabel("Evidence file")).toBeFocused();
});

test("C2: a refused approval closes the confirmation and shows the server's message", async () => {
  const day = "2026-11-25";
  await api("care", "PUT", `/collection-days/${day}`, { manualTotal: "0.00", notes: null });
  await api("care", "POST", `/collection-days/${day}/verify`);
  await openDay(admin, day);
  const approves = requests(admin, "POST", `/collection-days/${day}/approve`);
  await admin.getByRole("button", { name: "Approve", exact: true }).click();
  const confirm = admin.getByRole("alertdialog", { name: /Approve/ });
  await expect(confirm).toBeVisible();
  // Another administrator approves first, so this confirmation is refused (409).
  await api("admin", "POST", `/collection-days/${day}/approve`);
  const refused = admin.waitForResponse((response) => response.url().includes(`/collection-days/${day}/approve`));
  await confirm.getByRole("button", { name: "Approve day" }).click();
  expect((await refused).status()).toBe(409);
  await expect(confirm).toBeHidden();
  await expect(admin.getByText("Approved · locked")).toBeVisible();
  await expect(admin.getByRole("main").getByRole("alert")).toContainText("already approved");
  expect(approves).toHaveLength(1);
  await expect(admin.getByRole("heading", { name: "Sign-off" })).toBeFocused();
});

test("C2: removing evidence is confirmed, sent once and keeps focus on the page", async () => {
  const day = "2026-11-23";
  await openDay(care, day);
  await care.getByLabel("Manual total (PHP)").fill("0.00");
  await care.getByRole("button", { name: "Save reconciliation" }).click();
  await expect(care.getByRole("button", { name: "Verify", exact: true })).toBeEnabled();
  for (let i = 0; i < 2; i++) {
    await care.getByLabel("Evidence file").setInputFiles(png);
    const count = await care.getByRole("button", { name: "receipt.png" }).count();
    await care.getByRole("button", { name: "Attach evidence" }).click();
    await expect(care.getByRole("button", { name: "receipt.png" })).toHaveCount(count + 1);
  }
  const remove = care.getByRole("button", { name: "Remove", exact: true }).first();
  await remove.focus();
  await care.keyboard.press("Enter");
  const confirm = care.getByRole("alertdialog", { name: /Remove/ });
  await expect(confirm).toBeVisible();
  await care.keyboard.press("Escape");
  await expect(confirm).toBeHidden();
  await expect(remove).toBeFocused();

  const deletes = requests(care, "DELETE", new RegExp(`^/collection-days/${day}/files/`));
  await remove.click();
  await clickThrice(confirm.getByRole("button", { name: "Remove evidence" }));
  await expect(care.getByRole("button", { name: "receipt.png" })).toHaveCount(1);
  await expect(confirm).toBeHidden();
  expect(deletes).toHaveLength(1);
  await expect(care.getByRole("main").getByRole("alert")).toHaveCount(0);
  await expect(care.getByLabel("Evidence file")).toBeFocused();
  expect((await api<{ files: unknown[] }>("admin", "GET", `/collection-days/${day}`)).files).toHaveLength(1);
});

test("C3: a failed payment options read offers Retry in the payment dialog", async () => {
  const reads = await failReads(care, "/payments/options");
  await care.goto("/collections");
  await care.getByRole("button", { name: "New payment" }).click();
  const dialog = care.getByRole("dialog", { name: "New payment" });
  await expect(dialog.getByRole("alert").filter({ hasText: "Controlled read failure" })).toBeVisible();
  await reads.restore();
  await dialog.getByRole("button", { name: "Retry" }).click();
  await expect(dialog.getByLabel("Payment type").locator("option", { hasText: "Cash" })).toHaveCount(1);
  expect(await care.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true);
  await care.keyboard.press("Escape");
});

test("C4: Retry keeps focus on the page for a collection day and a dashboard", async () => {
  const day = await failReads(care, /^\/collection-days\//);
  await openDay(care, "2026-11-24");
  await expect(care.getByRole("alert").filter({ hasText: "Controlled read failure" })).toBeVisible();
  await day.restore();
  await care.getByRole("button", { name: "Retry" }).click();
  await expect(care.getByRole("heading", { name: "Sign-off" })).toBeVisible();
  await expect(care.getByLabel("Collection day")).toBeFocused();

  const sales = await failReads(admin, "/dashboards/sales");
  await admin.goto("/dashboard");
  await expect(admin.getByRole("alert").filter({ hasText: "Controlled read failure" })).toBeVisible();
  await sales.restore();
  await admin.getByRole("button", { name: "Retry" }).click();
  await expect(admin.getByRole("table", { name: "Daily sales" })).toBeVisible();
  expect(await focusedText(admin)).not.toBe("BODY");
  expect(await admin.evaluate(() => !!document.activeElement?.closest("[role=tabpanel]"))).toBe(true);
});
