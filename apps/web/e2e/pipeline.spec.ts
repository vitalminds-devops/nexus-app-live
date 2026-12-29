import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { API, PASSWORD, captureFailures, resetAndSeed, signIn } from "./support";

// UI/UX Phase 04B: keyboard access, read recovery and form feedback in Pipeline, customer detail and KYC.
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

type Lead = { id: string; customerId: string; jobOrder: { id: string; joNumber: string } | null };
let admin: string;
let closed: Lead;
const lead = (name: string) => call<Lead>("POST", "/leads/prospect", admin, {
  submissionId: randomUUID(),
  lead: { status: "LEAD" },
  customer: { firstName: name, lastName: "Pipeline" },
});

test.beforeAll(async () => {
  await resetAndSeed();
  admin = await token("admin");
  await call("POST", "/plans", admin, { family: "Fiber", name: "Fiber ID", requiredKycKinds: ["ID_FRONT"] });
  const plans = await call<{ id: string; name: string }[]>("GET", "/plans", admin);
  const sources = await call<{ id: string }[]>("GET", "/sales-sources", admin);
  for (const name of ["Lou", "Val", "Kay"]) await lead(name);
  closed = await call<Lead>("POST", `/leads/${(await lead("Cora")).id}/close-deal`, admin, {
    planId: plans.find((p) => p.name === "Fiber 100")!.id,
    salesSourceId: sources[0].id,
    installationType: "New installation",
    closedDealAt: new Date().toISOString(),
  });
});

const focusedLabel = (page: Page) => () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName);

const failReads =(page: Page, match: (url: URL) => boolean) =>
  page.route((url) => url.origin === API && match(url), (route) =>
    route.request().method() === "GET" ? route.fulfill({ status: 503, json: { message: "Controlled read failure" } }) : route.continue());

for (const view of [
  { username: "admin", width: 1440 },
  { username: "admin", width: 390 },
  { username: "viewer", width: 1440 },
] as const) {
  test(`a queue row opens its job order page by keyboard for ${view.username} at ${view.width}px`, async ({ browser }) => {
    const page = await signIn(browser, view.username, { width: view.width, height: 900 });
    try {
      const jo = closed.jobOrder!.joNumber;
      await page.goto("/sales?tab=FOR_VERIFICATION");
      const open = page.getByRole("link", { name: `Open ${jo}`, exact: true });
      await expect(open).toBeVisible();
      await page.getByRole("tab", { name: /^verification/i }).focus();
      // Radix makes the tab panel itself the next stop, then the first row's link.
      await page.keyboard.press("Tab");
      await expect(page.getByRole("tabpanel")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(open).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/job-orders\/[0-9a-f-]{36}/);
      await expect(page.getByRole("heading", { name: jo })).toBeVisible();
    } finally {
      await page.context().close();
    }
  });
}

test("a closed lead's pill opens its job order and a dialog opened from a pill returns focus to it", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    await page.goto("/sales?tab=leads&show=closed");
    const view = page.getByRole("button", { name: "View job order Cora Pipeline" });
    await expect(page.getByRole("button", { name: "Actions for Cora Pipeline" })).toHaveCount(0);
    await view.click();
    await expect(page).toHaveURL(new RegExp(`/job-orders/${closed.jobOrder!.id}`));
    await expect(page.getByRole("heading", { name: closed.jobOrder!.joNumber })).toBeVisible();

    await page.goto("/sales?tab=leads");
    const kay = page.getByRole("button", { name: "Close deal Kay Pipeline" });
    await kay.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Close deal" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect.poll(focusedLabel(page), { timeout: 1000 }).toBe("Close deal Kay Pipeline");

    // A dialog opened from the menu returns focus to the menu button.
    const menu = page.getByRole("button", { name: "Actions for Kay Pipeline" });
    await menu.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Edit lead" }).press("Enter");
    const edit = page.getByRole("dialog", { name: "Edit lead" });
    await expect(edit).toBeVisible();
    await edit.getByRole("button", { name: "Cancel" }).press("Enter");
    await expect(edit).toHaveCount(0);
    await expect.poll(focusedLabel(page), { timeout: 1000 }).toBe("Actions for Kay Pipeline");
  } finally {
    await page.context().close();
  }
});

test("Leads and queues report a failed read and recover with Retry", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    let refuse = true;
    await failReads(page, (url) => refuse && (url.pathname === "/leads" || (url.pathname === "/job-orders" && url.searchParams.has("status"))));
    await page.goto("/sales?tab=leads");
    const leadsError = page.getByRole("alert").filter({ hasText: "Controlled read failure" });
    await expect(leadsError).toBeVisible();
    await expect(page.getByText("No leads here.")).toHaveCount(0);
    refuse = false;
    await leadsError.getByRole("button", { name: "Retry" }).press("Enter");
    await expect(page.getByRole("row", { name: /Lou Pipeline/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Status", exact: true })).toBeFocused();

    refuse = true;
    await page.getByRole("tab", { name: /^verification/i }).click();
    const queueError = page.getByRole("alert").filter({ hasText: "Controlled read failure" });
    await expect(queueError).toBeVisible();
    await expect(page.getByText("Nothing to verify.")).toHaveCount(0);
    refuse = false;
    await queueError.getByRole("button", { name: "Retry" }).press("Enter");
    await expect(page.getByRole("link", { name: `Open ${closed.jobOrder!.joNumber}` })).toBeVisible();
    await expect(page.getByRole("tabpanel")).toBeFocused();
  } finally {
    await page.context().close();
  }
});

test("customer job orders report a failed read and recover with Retry", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    let refuse = true;
    await failReads(page, (url) => refuse && url.pathname === "/job-orders" && url.searchParams.has("customerId"));
    await page.goto("/customers");
    await page.getByRole("searchbox", { name: "Search customers" }).fill("Cora");
    await page.getByRole("row", { name: /Cora Pipeline/ }).getByText("Cora Pipeline").click();
    await page.getByRole("tab", { name: "Job orders" }).click();
    const panel = page.getByRole("tabpanel", { name: "Job orders" });
    const error = panel.getByRole("alert").filter({ hasText: "Controlled read failure" });
    await expect(error).toBeVisible();
    refuse = false;
    await error.getByRole("button", { name: "Retry" }).press("Enter");
    await expect(panel.getByRole("link", { name: new RegExp(closed.jobOrder!.joNumber) })).toBeVisible();
    await expect(panel).toBeFocused();
  } finally {
    await page.context().close();
  }
});

test("close deal does not report KYC files missing when the KYC read fails", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    let refuse = true;
    await failReads(page, (url) => refuse && url.pathname.endsWith("/kyc-files"));
    await page.goto("/sales?tab=leads");
    await page.getByRole("button", { name: "Close deal Val Pipeline" }).click();
    const dialog = page.getByRole("dialog", { name: "Close deal" });
    await dialog.getByLabel("Plan", { exact: true }).selectOption({ label: "Fiber · Fiber ID" });
    const error = dialog.getByRole("alert").filter({ hasText: "Controlled read failure" });
    await expect(error).toBeVisible();
    await expect(dialog.getByText(/KYC files? missing/)).toHaveCount(0);
    await expect(dialog.locator("button[type=submit]")).toHaveAttribute("aria-disabled", "true");
    refuse = false;
    await error.getByRole("button", { name: "Retry" }).click();
    await expect(dialog.getByRole("button", { name: "1 KYC file missing" })).toBeVisible();
  } finally {
    await page.context().close();
  }
});

test("close deal reports address errors at their fields and keeps focus in the form", async ({ browser }) => {
  const page = await signIn(browser, "admin", { width: 390, height: 844 });
  try {
    await page.goto("/sales?tab=leads");
    await page.getByRole("button", { name: "Close deal Val Pipeline" }).click();
    const dialog = page.getByRole("dialog", { name: "Close deal" });
    await dialog.getByLabel("Plan", { exact: true }).selectOption({ label: "Fiber · Fiber 100" });
    await dialog.getByLabel("Sales source").selectOption({ index: 1 });
    await dialog.getByLabel("Installation type").fill("New installation");
    await dialog.getByLabel("Another address").check();
    let posts = 0;
    page.on("request", (r) => r.method() === "POST" && r.url().endsWith("/close-deal") && posts++);
    await dialog.getByRole("button", { name: "Close deal" }).press("Enter");
    const province = dialog.getByLabel("Province", { exact: true });
    await expect(province).toBeFocused();
    await expect(province).toHaveAttribute("aria-invalid", "true");
    await expect(province).toHaveAccessibleDescription("Pick a province.");
    // The city stays disabled until a province is picked, so it carries no error of its own yet.
    await expect(dialog.getByLabel("City / municipality")).not.toHaveAttribute("aria-invalid", "true");
    await expect(dialog.getByLabel("Street", { exact: true })).toHaveAccessibleDescription(/Enter a street address/);
    expect(posts).toBe(0);
  } finally {
    await page.context().close();
  }
});

test("a close deal retried after a lost response refreshes the lists and keeps one job order", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    await page.goto("/sales?tab=leads");
    let lost = false;
    await page.route((url) => url.origin === API && url.pathname.endsWith("/close-deal"), async (route) => {
      if (lost) return route.continue();
      lost = true;
      await route.fetch(); // the server commits; the browser never sees the answer
      await route.abort("failed");
    });
    await page.getByRole("button", { name: "Close deal Lou Pipeline" }).click();
    const dialog = page.getByRole("dialog", { name: "Close deal" });
    await dialog.getByLabel("Plan", { exact: true }).selectOption({ label: "Fiber · Fiber 100" });
    await dialog.getByLabel("Sales source").selectOption({ index: 1 });
    await dialog.getByLabel("Installation type").fill("New installation");
    const submit = dialog.getByRole("button", { name: "Close deal" });
    await submit.press("Enter");
    await expect(dialog.getByRole("alert")).toContainText("Could not close the deal");
    await expect(dialog.getByLabel("Plan", { exact: true })).toBeFocused();
    await submit.press("Enter");
    await expect(dialog.getByRole("alert")).toContainText("already a close deal");
    await expect(dialog.getByLabel("Plan", { exact: true })).toBeFocused();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("row", { name: /Lou Pipeline/ })).toHaveCount(0);

    const leads = await call<(Lead & { customer: { firstName: string } })[]>("GET", "/leads?closed=true", admin);
    const lou = leads.filter((l) => l.customer.firstName === "Lou");
    expect(lou).toHaveLength(1);
    const orders = await call<unknown[]>("GET", `/job-orders?customerId=${lou[0].customerId}`, admin);
    expect(orders).toHaveLength(1);
  } finally {
    await page.context().close();
  }
});

test("close deal ignores repeated submits and cannot be dismissed while saving", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    await page.goto("/sales?tab=leads");
    let posts = 0;
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route((url) => url.origin === API && url.pathname.endsWith("/close-deal"), async (route) => {
      posts++;
      await held;
      await route.continue();
    });
    await page.getByRole("button", { name: "Close deal Kay Pipeline" }).click();
    const dialog = page.getByRole("dialog", { name: "Close deal" });
    await dialog.getByLabel("Plan", { exact: true }).selectOption({ label: "Fiber · Fiber 100" });
    await dialog.getByLabel("Sales source").selectOption({ index: 1 });
    const type = dialog.getByLabel("Installation type");
    await type.fill("New installation");
    // Three submits with no render in between: only the synchronous guard can stop the second and third.
    await page.locator("#close-form").evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); form.requestSubmit(); });
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    release();
    await expect(dialog).toBeHidden();
    expect(posts).toBe(1);

    // The new job order opens as a page.
    await expect(page).toHaveURL(/\/job-orders\/[0-9a-f-]{36}/);
    await expect(page.getByRole("heading", { name: /^ACT-/ })).toBeVisible();
  } finally {
    await page.context().close();
  }
});

test("removing a KYC file asks for confirmation and can be cancelled", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    const val = (await call<(Lead & { customer: { firstName: string } })[]>("GET", "/leads", admin)).find((l) => l.customer.firstName === "Val")!;
    const body = new FormData();
    body.set("kind", "ID_FRONT");
    body.set("file", new Blob(["%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"], { type: "application/pdf" }), "synthetic-id.pdf");
    const upload = await fetch(`${API}/customers/${val.customerId}/kyc-files`, { method: "POST", headers: { authorization: `Bearer ${admin}` }, body });
    expect(upload.ok).toBe(true);

    await page.goto("/customers");
    await page.getByRole("searchbox", { name: "Search customers" }).fill("Val");
    await page.getByRole("row", { name: /Val Pipeline/ }).getByText("Val Pipeline").click();
    await page.getByRole("tab", { name: "KYC" }).click();
    const remove = page.getByRole("button", { name: "Remove synthetic-id.pdf" });
    await remove.click();
    const confirm = page.getByRole("alertdialog", { name: /Remove synthetic-id.pdf/ });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(confirm).toHaveCount(0);
    await expect(remove).toBeFocused();
    const kept = await call<unknown[]>("GET", `/customers/${val.customerId}/kyc-files`, admin);
    expect(kept).toHaveLength(1);

    // A refused removal keeps the dialog open with the API's message.
    await page.route((url) => url.origin === API && url.pathname.includes("/kyc-files/"), (route) =>
      route.request().method() === "DELETE" ? route.fulfill({ status: 409, json: { message: "Controlled removal refusal" } }) : route.continue(), { times: 1 });
    await remove.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await expect(page.getByRole("alertdialog").getByText("Controlled removal refusal")).toBeVisible();

    await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await expect(remove).toHaveCount(0);
    await expect(page.getByRole("tabpanel", { name: "KYC" }).getByRole("button", { name: "Upload" }).first()).toBeFocused();
    const left = await call<unknown[]>("GET", `/customers/${val.customerId}/kyc-files`, admin);
    expect(left).toHaveLength(0);
  } finally {
    await page.context().close();
  }
});

test("a move that took its row out of the queue focuses the next row", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    const jo = closed.jobOrder!.joNumber;
    await page.goto("/sales?tab=FOR_VERIFICATION");
    const open = page.getByRole("link", { name: `Open ${jo}`, exact: true });
    await page.getByRole("button", { name: `Verify ${jo}`, exact: true }).click();
    const move = page.getByRole("dialog", { name: `${jo} → For validation` });
    await move.getByRole("button", { name: "Move to For validation" }).click();
    await expect(move).toHaveCount(0);
    await expect(open).toHaveCount(0);
    // Kay's close deal (earlier test) is still waiting for verification; Cora's row is gone.
    await expect.poll(focusedLabel(page), { timeout: 1000 }).toMatch(/^Open ACT-/);
    expect(await focusedLabel(page)()).not.toBe(`Open ${jo}`);
  } finally {
    await page.context().close();
  }
});

test("a lead row opens its page; the pill and the menu do not, and the crumb restores the filters", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    await page.goto("/sales?tab=leads&status=LEAD");
    const row = page.getByRole("row", { name: /Val Pipeline/ });
    // The pill and the menu button stay on the list.
    await row.getByRole("button", { name: "Close deal Val Pipeline" }).click();
    await page.getByRole("dialog", { name: "Close deal" }).getByRole("button", { name: "Cancel" }).click();
    await row.getByRole("button", { name: "Actions for Val Pipeline" }).click();
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/\/sales\?/);
    // Enter on the main column's link, and a click on the row, open the page.
    await row.getByRole("link", { name: "Open Val Pipeline" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/sales\/leads\/[0-9a-f-]{36}/);
    await expect(page.getByRole("heading", { name: "Val Pipeline", level: 1 })).toBeVisible();
    const crumbs = page.getByRole("navigation", { name: "breadcrumb" });
    await expect(crumbs.getByRole("link", { name: "Pipeline" })).toBeVisible();
    for (const label of ["Lead status", "Plan", "KYC files", "Created"]) await expect(page.locator("[data-kpi-strip]").getByText(label, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Close deal", exact: true })).toBeVisible();
    await crumbs.getByRole("link", { name: "Pipeline" }).click();
    await expect(page).toHaveURL(/status=LEAD/);
    await expect(page.getByRole("button", { name: "Status: Lead" })).toBeVisible();
    await page.getByRole("row", { name: /Kay Pipeline/ }).getByText("Kay Pipeline").click();
    await expect(page).toHaveURL(/\/sales\/leads\//);
  } finally {
    await page.context().close();
  }
});

test("a closed deal's lead page links to its job order, and an unknown lead is not found", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    await page.goto(`/sales/leads/${(await call<Lead[]>("GET", "/leads?closed=true", admin))[0].id}`);
    await expect(page.getByRole("heading", { name: "Cora Pipeline", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit lead" })).toHaveCount(0);
    await page.getByRole("link", { name: "View job order" }).click();
    await expect(page).toHaveURL(new RegExp(`/job-orders/${closed.jobOrder!.id}`));
    for (const id of [randomUUID(), "not-a-uuid"]) {
      await page.goto(`/sales/leads/${id}`);
      await expect(page.getByRole("heading", { name: "Lead not found" })).toBeVisible();
    }
  } finally {
    await page.context().close();
  }
});

test("Edit lead on the lead page saves and Close deal there opens the job order", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    const val = (await call<(Lead & { customer: { firstName: string } })[]>("GET", "/leads?closed=false", admin)).find((l) => l.customer.firstName === "Val")!;
    await page.goto(`/sales/leads/${val.id}`);
    await page.getByRole("button", { name: "Edit lead" }).click();
    const edit = page.getByRole("dialog", { name: "Edit lead" });
    await edit.getByLabel("Remarks").fill("Called twice");
    await edit.getByRole("button", { name: "Save", exact: true }).click();
    await expect(edit).toBeHidden();
    await expect(page.getByText("Called twice")).toBeVisible();
    await page.getByRole("button", { name: "Close deal", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Close deal" })).toBeVisible();
  } finally {
    await page.context().close();
  }
});
