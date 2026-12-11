import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { API, PASSWORD, captureFailures, resetAndSeed, signIn } from "./support";

captureFailures();

test.beforeAll(async () => {
  await resetAndSeed();
});

async function authorize(request: APIRequestContext, login: string) {
  const response = await request.post(`${API}/auth/login`, { data: { login, password: PASSWORD } });
  expect(response.ok()).toBe(true);
  return { Authorization: `Bearer ${(await response.json()).accessToken}` };
}

async function chooseTenant(page: Page, previous: string, name: string) {
  await page.getByRole("button", { name: previous, exact: true }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

test("dashboard dates use tenant days and dashboard tabs use module permissions", async ({ browser, request }) => {
  const sales = await signIn(browser, "sales");
  const dispatch = await signIn(browser, "dispatch");
  const admin = await authorize(request, "admin");
  try {
    await sales.clock.setFixedTime(new Date("2026-11-30T17:00:00Z"));
    await sales.goto("/dashboard");
    await expect(sales.getByLabel("From", { exact: true })).toHaveValue("2026-12-01");
    await expect(sales.getByLabel("To", { exact: true })).toHaveValue("2026-12-01");
    await expect(sales.getByRole("tablist", { name: "Dashboards" }).getByRole("tab")).toHaveText(["Sales"]);
    await expect(sales.getByText("Your assigned sales activity")).toBeVisible();
    await expect(sales.getByRole("table", { name: "Activation targets vs actual" })).toHaveCount(0);

    await sales.getByLabel("From", { exact: true }).fill("2026-12-02");
    await sales.getByRole("button", { name: "Apply range" }).click();
    await expect(sales.getByRole("main").getByRole("alert")).toContainText("end date on or after");
    await sales.getByLabel("From", { exact: true }).fill("2026-11-01");
    const aggregate = sales.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === "/dashboards/sales" && url.searchParams.get("from") === "2026-11-01" && url.searchParams.get("to") === "2026-12-01";
    });
    await sales.getByRole("button", { name: "Apply range" }).click();
    expect((await aggregate).ok()).toBe(true);

    await dispatch.goto("/dashboard");
    await dispatch.getByRole("tab", { name: "Dispatch", exact: true }).click();
    await expect(dispatch.getByRole("table", { name: "Current backlog" })).toBeVisible();
    const restriction = await request.put(`${API}/role-restrictions`, {
      headers: admin, data: { role: "DISPATCH", module: "NETWORK", restricted: true },
    });
    expect(restriction.ok()).toBe(true);
    await dispatch.reload();
    await dispatch.getByRole("tab", { name: "Business Center", exact: true }).click();
    await expect(dispatch.getByRole("table", { name: "Outbound calls" })).toBeVisible();
    await expect(dispatch.getByRole("table", { name: "Daily collections" })).toHaveCount(0);
    await expect(dispatch.getByText("Current open outages")).toHaveCount(0);
  } finally {
    await dispatch.context().close();
    await sales.context().close();
  }
});

test("queues an Excel report, downloads it, and filters platform history by tenant", async ({ browser, request }) => {
  const root = await signIn(browser, "root");
  const auth = await authorize(request, "root");
  try {
    const response = await request.post(`${API}/tenants`, {
      headers: auth, data: { slug: "reporting-test", name: "Reporting Test", timezone: "America/Los_Angeles" },
    });
    expect(response.ok()).toBe(true);
    await root.goto("/reports");
    await expect(root.getByText("Choose a tenant from the sidebar.")).toBeVisible();
    await chooseTenant(root, "Choose a tenant", "Demo MSP");
    await root.getByLabel("Report type").selectOption("stock_balances");
    await expect(root.getByLabel("From", { exact: true })).toHaveCount(0);
    const queued = root.waitForResponse((res) => res.url() === `${API}/reports` && res.request().method() === "POST");
    await root.getByRole("button", { name: "Generate Excel" }).click();
    expect((await queued).status()).toBe(202);
    const row = root.getByRole("row", { name: /Stock balances/ });
    await expect(row.getByText("Ready")).toBeVisible({ timeout: 20_000 });
    const download = root.waitForEvent("download");
    await row.getByRole("button", { name: "Download Stock balances (now)" }).click();
    expect((await download).suggestedFilename()).toMatch(/^stock_balances-.*\.xlsx$/);

    await chooseTenant(root, "Demo MSP", "Reporting Test");
    await expect(root.getByText(/calendar days in America\/Los_Angeles/)).toBeVisible();
    await expect(root.getByText("Your report requests will appear here.")).toBeVisible();
    await chooseTenant(root, "Reporting Test", "Demo MSP");
    await expect(row.getByText("Ready")).toBeVisible();
  } finally {
    await root.context().close();
  }
});

test("shows a worker failure and offers no download for the failed request", async ({ browser }) => {
  const admin = await signIn(browser, "admin");
  try {
    await admin.route(`${API}/reports`, (route) => route.fulfill({ json: [{
      id: "failed-report",
      type: "sales",
      status: "FAILED",
      createdAt: "2026-12-01T00:00:00Z",
      params: { from: "2026-11-01", to: "2026-11-30" },
      error: "More than 200000 rows; choose a shorter range",
      rowCount: null,
    }] }));
    await admin.goto("/reports");
    const row = admin.getByRole("row", { name: /Close deals/ });
    await expect(row.getByText("Failed", { exact: true })).toBeVisible();
    await expect(row.getByText(/choose a shorter range/)).toBeVisible();
    await expect(row.getByRole("button")).toHaveCount(0);
  } finally {
    await admin.context().close();
  }
});

test("admin can create and edit a target while a sales agent has no management controls", async ({ browser }) => {
  const admin = await signIn(browser, "admin");
  const sales = await signIn(browser, "sales");
  try {
    await admin.goto("/settings");
    await admin.getByRole("tab", { name: "Activation targets" }).click();
    await admin.getByRole("button", { name: "New target" }).click();
    const dialog = admin.getByRole("dialog", { name: "New activation target" });
    await dialog.getByLabel("Plan family").selectOption("Fiber");
    await dialog.getByLabel("Source").selectOption("INTERNAL");
    await dialog.getByLabel("Target activations").fill("10");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();

    const row = admin.getByRole("row", { name: /Fiber Internal 10/ });
    await row.getByRole("button", { name: "Edit target" }).click();
    const edit = admin.getByRole("dialog", { name: "Edit activation target" });
    await edit.getByLabel("Target activations").fill("12");
    await edit.getByRole("button", { name: "Save", exact: true }).click();
    await expect(admin.getByRole("row", { name: /Fiber Internal 12/ })).toBeVisible();

    await sales.goto("/settings");
    await expect(sales.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
    await expect(sales.getByRole("tab", { name: "Activation targets" })).toHaveCount(0);
  } finally {
    await sales.context().close();
    await admin.context().close();
  }
});
