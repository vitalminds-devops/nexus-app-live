import { expect, test, type Page } from "@playwright/test";
import { API, PASSWORD, WEB, captureFailures, pickDay, resetAndSeedDispatch, signIn, pickDateTime, moveCard } from "./support";

// UI/UX Phase 04C: read recovery, focus and duplicate-submit protection in job orders and Dispatch.
captureFailures();
test.use({ actionTimeout: 10_000 });

async function token(login: string) {
  const r = await fetch(`${API}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login, password: PASSWORD }) });
  return ((await r.json()) as { accessToken: string }).accessToken;
}
async function call<T>(method: string, path: string, auth: string, body?: unknown): Promise<T> {
  const r = await fetch(`${API}${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${auth}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
  return (await r.json()) as T;
}

type Jo = { id: string; joNumber: string };
type Crew = { id: string; name: string; leaderId: string | null; driverId: string | null; members: unknown[] };
let auth: string;
let page: Page;
let customerId: string;

const failReads = (match: (url: URL) => boolean) =>
  page.route((url) => url.origin === API && match(url), (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" }, json: { message: "Controlled read failure" } })
      : route.fallback());

/** A business day `days` ahead in the tenant's timezone, and a dispatch time on it. */
function future(days: number, i = 0) {
  const at = new Date(Date.now() + days * 86400_000 + i);
  return { at: at.toISOString(), day: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(at) };
}
const visit = () => call<Jo>("POST", "/job-orders", auth, { type: "VISIT", customerId });
async function dispatched(days: number, n: number) {
  const [crew] = await call<Crew[]>("GET", "/crews", auth);
  const out: Jo[] = [];
  for (let i = 0; i < n; i++) {
    const jo = await visit();
    await call("POST", `/job-orders/${jo.id}/transitions`, auth, { to: "DISPATCHED", crewId: crew.id, dispatchedAt: future(days, i).at });
    out.push(jo);
  }
  return out;
}

test.beforeAll(async ({ browser }) => {
  await resetAndSeedDispatch();
  auth = await token("dispatch");
  customerId = (await call<{ id: string }[]>("GET", "/customers", auth))[0].id;
  page = await signIn(browser, "dispatch");
});
test.afterEach(async () => {
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("Edit crew with a failed technicians read cannot clear the leader", async () => {
  const before = (await call<Crew[]>("GET", "/crews", auth)).find((c) => c.name === "Crew Bravo")!;
  await failReads((url) => url.pathname === "/users/lookup");
  await page.goto("/dispatch?tab=crews");
  const actions = page.getByRole("button", { name: "Edit Crew Bravo" });
  await actions.click();
  const dialog = page.getByRole("dialog", { name: "Edit Crew Bravo" });
  const alert = dialog.getByRole("alert").filter({ hasText: "Controlled read failure" });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
  await page.unrouteAll();
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(dialog.getByLabel("Leader")).toHaveValue(before.leaderId!);
  await expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  // Opened from its row's pill: focus goes back to that pill.
  await expect(actions).toBeFocused();
  const after = (await call<Crew[]>("GET", "/crews", auth)).find((c) => c.name === "Crew Bravo")!;
  expect(after).toMatchObject({ leaderId: before.leaderId, driverId: before.driverId });
});

test("Crews report a failed read and recover with Retry", async () => {
  await failReads((url) => url.pathname === "/crews");
  await page.goto("/dispatch?tab=crews");
  const alert = page.getByRole("alert").filter({ hasText: "Controlled read failure" });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("No crews yet.")).toHaveCount(0);
  await page.unrouteAll();
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Crew Alpha", { exact: true })).toBeVisible();
});

test("the dispatch dialog reports a failed crews read and recovers", async () => {
  const jo = await visit();
  await failReads((url) => url.pathname === "/crews");
  await page.goto("/job-orders?status=FOR_DISPATCH");
  await page.getByRole("button", { name: `Dispatch ${jo.joNumber}`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `${jo.joNumber} → Dispatched` });
  const alert = dialog.getByRole("alert").filter({ hasText: "Controlled read failure" });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByRole("button", { name: "Move to Dispatched" })).toBeDisabled();
  await page.unrouteAll();
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(dialog.getByLabel("Leader", { exact: true }).locator("option", { hasText: "Teo Ramos · Crew Alpha" })).toHaveCount(1);
  await expect(dialog.getByRole("button", { name: "Move to Dispatched" })).toBeEnabled();
  await page.keyboard.press("Escape");
});

test("keyboard reordering keeps focus on the moved row", async () => {
  const [a, b] = await dispatched(3, 2);
  await page.goto("/dispatch");
  await pickDay(page, "Dispatch day", future(3).day);
  const order = () => page.getByRole("button", { name: /^Reorder / }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  await expect.poll(order).toEqual([`Reorder ${a.joNumber}`, `Reorder ${b.joNumber}`]);
  const saved = page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === "/dispatches/sequence");
  await moveCard(page, b.joNumber, "earlier");
  expect((await saved).ok()).toBe(true);
  // b is now first and its handle keeps the focus.
  await expect.poll(order).toEqual([`Reorder ${b.joNumber}`, `Reorder ${a.joNumber}`]);
  await expect(page.getByRole("button", { name: `Reorder ${b.joNumber}` })).toBeFocused();
  await moveCard(page, b.joNumber, "later");
  await expect.poll(order).toEqual([`Reorder ${a.joNumber}`, `Reorder ${b.joNumber}`]);
  await expect(page.getByRole("button", { name: `Reorder ${b.joNumber}` })).toBeFocused();
});

test("the group dialog returns focus to the row's menu button", async () => {
  const [jo] = await dispatched(5, 1);
  await page.goto("/dispatch");
  await pickDay(page, "Dispatch day", future(5).day);
  const button = page.getByRole("button", { name: `Actions for ${jo.joNumber}` });
  const dialog = page.getByRole("dialog", { name: "Municipality group" });
  await button.click();
  await page.getByRole("menuitem", { name: "Set group" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
  await button.click();
  await page.getByRole("menuitem", { name: "Set group" }).click();
  await dialog.getByLabel("Group (leave empty to clear)").fill("Calapan");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Calapan" })).toBeVisible();
  await expect(page.getByRole("button", { name: `Actions for ${jo.joNumber}` })).toBeFocused();
});

test("a refused reorder reloads the board", async () => {
  const [a, b] = await dispatched(4, 2);
  await page.goto("/dispatch");
  await pickDay(page, "Dispatch day", future(4).day);
  await expect(page.getByRole("button", { name: `Reorder ${b.joNumber}` })).toBeVisible();
  // Another dispatcher moves a to the next day.
  const [attempt] = await call<{ id: string; crew: { id: string } }[]>("GET", `/job-orders/${a.id}/dispatches`, auth);
  await call("PUT", `/job-orders/${a.id}/dispatch`, auth, { crewId: attempt.crew.id, expectedDispatchId: attempt.id, dispatchedAt: future(5).at });
  const refused = page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === "/dispatches/sequence");
  await moveCard(page, b.joNumber, "earlier");
  expect((await refused).status()).toBe(400);
  await expect(page.getByRole("button", { name: `Actions for ${a.joNumber}` })).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Actions for ${b.joNumber}` })).toBeVisible();
});

test("a move that takes the row out of the list returns focus to the list", async () => {
  await visit();
  const jo = await visit();
  await page.goto("/job-orders?status=FOR_DISPATCH");
  await page.getByRole("button", { name: `Dispatch ${jo.joNumber}`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `${jo.joNumber} → Dispatched` });
  await pickDateTime(dialog.page(), dialog.getByLabel("Dispatch day and time"), `${future(6).day}T09:00`);
  await dialog.getByRole("button", { name: "Move to Dispatched" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("link", { name: `Open ${jo.joNumber}` })).toHaveCount(0);
  await expect(page.locator("a[data-open-row]").first()).toBeFocused();
});

test("the transition dialog sends one request, stays open while saving and focuses a refusal", async () => {
  const jo = await visit();
  await page.goto("/job-orders?status=FOR_DISPATCH");
  await page.getByRole("button", { name: `Dispatch ${jo.joNumber}`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `${jo.joNumber} → Dispatched` });
  // Today without a crew: the server refuses.
  await dialog.getByRole("button", { name: "Move to Dispatched" }).click();
  const refusal = dialog.getByRole("alert").filter({ hasText: /crew with a leader/ });
  await expect(refusal).toBeFocused();

  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let posts = 0;
  await page.route((url) => url.pathname === `/job-orders/${jo.id}/transitions`, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posts++;
    await held;
    await route.continue();
  });
  await pickDateTime(dialog.page(), dialog.getByLabel("Dispatch day and time"), `${future(7).day}T09:00`);
  await dialog.evaluate((el) => {
    const form = el.querySelector("form")!;
    form.requestSubmit();
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect.poll(() => posts).toBe(1);
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  release();
  await expect(dialog).toHaveCount(0);
  expect(posts).toBe(1);
  const history = await call<{ toStatus: string }[]>("GET", `/job-orders/${jo.id}/history`, auth);
  expect(history.filter((h) => h.toStatus === "DISPATCHED")).toHaveLength(1);
});

test("removing an attachment asks first", async () => {
  const jo = await visit();
  await page.goto(`/job-orders/${jo.id}`);
  const sheet = page.locator("main");
  await sheet.getByRole("tab", { name: "Files" }).click();
  await sheet.getByLabel("Attachment file").setInputFiles("e2e/fixtures/sample.pdf");
  const remove = sheet.getByRole("button", { name: "Remove sample.pdf" });
  await remove.click();
  const confirm = page.getByRole("alertdialog", { name: /Remove sample\.pdf/ });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(remove).toBeFocused();
  expect(await call<unknown[]>("GET", `/job-orders/${jo.id}/attachments`, auth)).toHaveLength(1);
  await remove.click();
  await confirm.getByRole("button", { name: "Remove" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(remove).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: "Upload" })).toBeFocused();
  expect(await call<unknown[]>("GET", `/job-orders/${jo.id}/attachments`, auth)).toHaveLength(0);
});

test("New job order does not report KYC files missing when the KYC read failed", async () => {
  await call("POST", "/plans", await token("admin"), { family: "Fiber", name: "Fiber ID", requiredKycKinds: ["ID_FRONT"] });
  await failReads((url) => url.pathname.endsWith("/kyc-files"));
  await page.goto("/job-orders/new");
  await page.getByLabel("Customer", { exact: true }).fill("Jose");
  await page.getByRole("option", { name: /^Jose Rizal/ }).click();
  await page.getByLabel("Type", { exact: true }).selectOption({ label: "Activation (instant install)" });
  await page.getByLabel("Plan").selectOption({ label: "Fiber · Fiber ID" });
  await expect(page.getByRole("alert").filter({ hasText: "Controlled read failure" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/KYC files? missing/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
});

test("a move dialog returns focus to the control it came from", async () => {
  const jo = await visit();
  await page.goto("/job-orders");
  const pill = page.getByRole("button", { name: `Dispatch ${jo.joNumber}`, exact: true });
  await pill.click();
  const dialog = page.getByRole("dialog", { name: `${jo.joNumber} → Dispatched` });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  // The job order is still in the list: back to its own pill, not the first row.
  await expect(pill).toBeFocused();

  await page.getByRole("link", { name: `Open ${jo.joNumber}`, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/job-orders/${jo.id}`));
  const header = page.getByRole("button", { name: "Dispatch", exact: true });
  await header.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(header).toBeFocused();
});

test("a committed move closes the dialog even when the lists cannot refresh", async () => {
  const jo = await visit();
  await page.goto("/job-orders?status=FOR_DISPATCH");
  await page.getByRole("button", { name: `Dispatch ${jo.joNumber}`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `${jo.joNumber} → Dispatched` });
  await pickDateTime(dialog.page(), dialog.getByLabel("Dispatch day and time"), `${future(8).day}T09:00`);
  // Every list read after the move hangs.
  await page.route((url) => url.origin === API && url.pathname.startsWith("/job-orders") && !url.pathname.endsWith("/transitions"), () => {});
  await dialog.getByRole("button", { name: "Move to Dispatched" }).click();
  await expect(dialog).toHaveCount(0, { timeout: 5_000 });
  expect(await call<{ status: string }>("GET", `/job-orders/${jo.id}`, auth)).toMatchObject({ status: "DISPATCHED" });
});

test("the dispatch dialog waits for the crews before it can save", async () => {
  const jo = await visit();
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route((url) => url.origin === API && url.pathname === "/crews", async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto("/job-orders?status=FOR_DISPATCH");
  await page.getByRole("button", { name: `Dispatch ${jo.joNumber}`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `${jo.joNumber} → Dispatched` });
  await expect(dialog.getByRole("button", { name: "Move to Dispatched" })).toBeDisabled();
  release();
  await expect(dialog.getByRole("button", { name: "Move to Dispatched" })).toBeEnabled();
  await page.keyboard.press("Escape");
});

test("a failed background reload keeps the crew dialog's edits", async ({ browser }) => {
  const own = await signIn(browser, "dispatch");
  try {
    await own.clock.install();
    await own.goto("/dispatch?tab=crews");
    const open = async () => {
      await own.getByRole("button", { name: "Actions for Crew Bravo" }).click();
      await own.getByRole("menuitem", { name: "Edit" }).click();
      return own.getByRole("dialog", { name: "Edit Crew Bravo" });
    };
    let dialog = await open();
    // Crew Bravo has a leader: a value means the technicians list is in.
    await expect(dialog.getByLabel("Leader")).not.toHaveValue("");
    await own.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    // The technicians list is stale now, so reopening reloads it in the background; that reload fails.
    await own.clock.fastForward(31_000);
    await own.route((url) => url.origin === API && url.pathname === "/users/lookup", (route) =>
      route.fulfill({ status: 503, headers: { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" }, json: { message: "Controlled read failure" } }));
    dialog = await open();
    const leader = dialog.getByLabel("Leader");
    const other = await leader.locator("option").nth(1).getAttribute("value");
    await leader.selectOption(other!);
    await own.clock.fastForward(10_000);
    await expect(dialog.getByRole("alert").filter({ hasText: "Controlled read failure" })).toBeVisible();
    await expect(leader).toHaveValue(other!);
    await expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled();
  } finally {
    await own.context().close();
  }
});

test("after a refused reorder focus stays on the row's controls", async () => {
  const [a, b] = await dispatched(9, 2);
  await page.goto("/dispatch");
  await pickDay(page, "Dispatch day", future(9).day);
  const [attempt] = await call<{ id: string; crew: { id: string } }[]>("GET", `/job-orders/${a.id}/dispatches`, auth);
  await call("PUT", `/job-orders/${a.id}/dispatch`, auth, { crewId: attempt.crew.id, expectedDispatchId: attempt.id, dispatchedAt: future(10).at });
  await moveCard(page, b.joNumber, "earlier");
  await expect(page.getByRole("button", { name: `Actions for ${a.joNumber}` })).toHaveCount(0);
  // b is alone on the day after the reload: focus returns to its handle.
  await expect(page.getByRole("button", { name: `Reorder ${b.joNumber}` })).toBeFocused();
});

test("a failed attachment removal keeps focus in the confirmation and sends one request", async () => {
  const jo = await visit();
  await page.goto(`/job-orders/${jo.id}`);
  const sheet = page.locator("main");
  await sheet.getByRole("tab", { name: "Files" }).click();
  await sheet.getByLabel("Attachment file").setInputFiles("e2e/fixtures/sample.pdf");
  await sheet.getByRole("button", { name: "Remove sample.pdf" }).click();
  const confirm = page.getByRole("alertdialog", { name: /Remove sample\.pdf/ });
  let deletes = 0;
  await page.route((url) => url.origin === API && url.pathname.startsWith(`/job-orders/${jo.id}/attachments/`), (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    deletes++;
    return route.fulfill({ status: 409, headers: { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" }, json: { message: "Controlled refusal" } });
  });
  await confirm.getByRole("button", { name: "Remove" }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  const refusal = confirm.getByRole("alert").filter({ hasText: "Controlled refusal" });
  await expect(refusal).toBeFocused();
  expect(deletes).toBe(1);
  await confirm.getByRole("button", { name: "Cancel" }).click();
  expect(await call<unknown[]>("GET", `/job-orders/${jo.id}/attachments`, auth)).toHaveLength(1);
});

test("a stale outcome form is refused again on retry", async () => {
  const jo = await visit();
  const [crew] = await call<Crew[]>("GET", "/crews", auth);
  const original = await call<{ openDispatchId: string; dispatchedAt: string }>("POST", `/job-orders/${jo.id}/transitions`, auth, { to: "DISPATCHED", crewId: crew.id });
  await page.goto("/job-orders?status=DISPATCHED");
  await page.getByRole("button", { name: `Resolve ${jo.joNumber}`, exact: true }).click();
  const form = page.getByRole("dialog", { name: `${jo.joNumber} → Resolved` });
  await form.getByLabel("Customer account number").fill("ACC-STALE-RETRY");
  await call("POST", `/job-orders/${jo.id}/transitions`, auth, { to: "RESCHEDULED", note: "Reassign", expectedDispatchId: original.openDispatchId });
  await call("POST", `/job-orders/${jo.id}/transitions`, auth, { to: "FOR_DISPATCH", installationSchedule: new Date(Date.now() + 60_000).toISOString() });
  await call("POST", `/job-orders/${jo.id}/transitions`, auth, { to: "DISPATCHED", crewId: crew.id });
  for (let i = 0; i < 2; i++) {
    const sent = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `/job-orders/${jo.id}/transitions`);
    await form.getByRole("button", { name: "Move to Resolved" }).click();
    const response = await sent;
    expect(response.status()).toBe(409);
    expect(response.request().postDataJSON()).toMatchObject({ expectedDispatchId: original.openDispatchId });
    await expect(form.getByLabel("Customer account number")).toHaveValue("ACC-STALE-RETRY");
  }
  expect(await call<{ status: string }>("GET", `/job-orders/${jo.id}`, auth)).toMatchObject({ status: "DISPATCHED" });
  await page.keyboard.press("Escape");
});

test("a row opens its page, the pill makes the next move and the back link keeps the filters", async () => {
  const [jo] = await dispatched(11, 1);
  await page.goto("/job-orders?status=DISPATCHED");
  const row = page.locator("tbody tr").filter({ hasText: jo.joNumber });
  // Pill and menu never open the row; the red Cancel is last.
  await row.getByRole("button", { name: `Actions for ${jo.joNumber}`, exact: true }).click();
  await expect(page.getByRole("menuitem").last()).toHaveText("Cancel");
  await expect(page.getByRole("menuitem", { name: "Cancel" })).toHaveAttribute("data-variant", "destructive");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/status=DISPATCHED/);
  await expect(page).not.toHaveURL(/job-orders\/[0-9a-f-]{36}/);
  await row.locator("td").nth(1).click();
  await expect(page).toHaveURL(new RegExp(`/job-orders/${jo.id}`));
  await expect(page.getByRole("heading", { name: jo.joNumber })).toBeVisible();
  const crumbs = page.getByRole("navigation", { name: "breadcrumb" });
  await crumbs.getByRole("link", { name: "Job orders" }).click();
  await expect(page).toHaveURL(/\/job-orders\?status=DISPATCHED/);
});

test("the detail page has the header actions, tabs and a not-found view", async () => {
  const [jo] = await dispatched(13, 1);
  await page.goto(`/job-orders/${jo.id}?from=customer:${customerId}`);
  await expect(page.getByRole("navigation", { name: "breadcrumb" })).toContainText("Customers");
  await expect(page.getByRole("navigation", { name: "breadcrumb" })).toContainText(jo.joNumber);
  await expect(page.getByRole("button", { name: /^Resolve$|^Mark installed$/ })).toBeVisible();
  await expect(page.locator("[data-kpi-strip] > div")).toHaveCount(4);
  for (const tab of ["Overview", "Dispatches", "Calls", "Files", "SAR"]) await expect(page.getByRole("tab", { name: tab })).toBeVisible();
  await page.getByRole("button", { name: `More actions for ${jo.joNumber}` }).click();
  await expect(page.getByRole("menuitem").last()).toHaveText("Cancel");
  await page.keyboard.press("Escape");
  await page.screenshot({ path: "test-results/jod-light.png", fullPage: true });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: "test-results/jod-dark.png", fullPage: true });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/job-orders/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { name: "Job order not found" })).toBeVisible();
  await page.goto("/job-orders");
  await expect(page.locator("tbody tr").first().getByRole("link")).toBeVisible();
  await expect(page.locator("[data-kpi-strip]")).toBeVisible();
  await page.screenshot({ path: "test-results/jol-light.png" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: "test-results/jol-dark.png" });
  await page.emulateMedia({ colorScheme: "light" });
});

test("a closed job order has no pill and no more-actions button", async () => {
  const [jo] = await dispatched(12, 1);
  const open = await call<{ openDispatchId: string }>("GET", `/job-orders/${jo.id}`, auth);
  await call("POST", `/job-orders/${jo.id}/transitions`, auth, { to: "CANCELLED", note: "closing", completedAt: new Date(Date.parse(future(12).at) + 3600_000).toISOString(), expectedDispatchId: open.openDispatchId });
  // A cancelled visit has no way back: no moves, no menu.
  await page.goto("/job-orders?status=CANCELLED");
  const row = page.locator("tbody tr").filter({ hasText: jo.joNumber });
  await expect(row).toBeVisible();
  await expect(row.getByRole("button")).toHaveCount(0);
});

test("the detail page reports a failed actions read and retries it", async () => {
  const jo = await visit();
  await failReads((url) => url.pathname === `/job-orders/${jo.id}/transitions`);
  await page.goto(`/job-orders/${jo.id}`);
  const alert = page.getByRole("alert").filter({ hasText: "Could not load actions" });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Dispatch", exact: true })).toHaveCount(0);
  await page.unrouteAll();
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("button", { name: "Dispatch", exact: true })).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test("the back link returns to the same list page", async () => {
  for (let i = 0; i < 26; i++) await visit();
  await page.goto("/job-orders");
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("Page 2")).toBeVisible();
  const link = page.getByRole("link", { name: /^Open / }).first();
  const number = (await link.textContent())!.trim();
  await link.click();
  await expect(page.getByRole("heading", { name: number })).toBeVisible();
  await page.getByRole("navigation", { name: "breadcrumb" }).getByRole("link", { name: "Job orders" }).click();
  await expect(page).toHaveURL(/pages=/);
  await expect(page.getByText("Page 2")).toBeVisible();
  await expect(page.getByRole("link", { name: `Open ${number}` })).toBeVisible();
});
