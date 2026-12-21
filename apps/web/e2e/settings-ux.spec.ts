import { expect, test, type Page, type Route } from "@playwright/test";
import { API, PASSWORD, WEB, captureFailures, resetAndSeed, signIn } from "./support";

// UI/UX Phase 04H regressions (docs/superpowers/plans/2026-12-15-uiux-phase-04h-settings-tenants.md).
// Temporary passwords appear here: no trace or screenshot, and the dialog's <code> is masked before anything else runs.
test.use({ trace: "off", screenshot: "off", video: "off" });
captureFailures();

const CORS = { "Access-Control-Allow-Origin": WEB, "Access-Control-Allow-Credentials": "true" };
const png = { name: "logo.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489", "hex") };
const tokens: Record<string, string> = {};
let admin: Page;
let root: Page;

async function api<T>(user: string, method: string, path: string, data?: object): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method, headers: { Authorization: `Bearer ${tokens[user]}`, "content-type": "application/json" }, body: data && JSON.stringify(data),
  });
  expect(response.ok, `${method} ${path}`).toBeTruthy();
  return (response.status === 204 ? undefined : response.json()) as Promise<T>;
}

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  for (const user of ["admin", "root"]) {
    const login = await fetch(`${API}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: user, password: PASSWORD }) });
    tokens[user] = (await login.json()).accessToken;
  }
  // The response's temporary password is discarded unread.
  for (const [firstName, username] of [["Reset", "probe-reset"], ["Leaving", "probe-leaving"]]) {
    await api("admin", "POST", "/users", { firstName, lastName: "Probe", username, role: "TECHNICIAN" });
  }
  admin = await signIn(browser, "admin");
  root = await signIn(browser, "root");
});

test.afterAll(async () => {
  await admin?.context().close();
  await root?.context().close();
});

function requests(page: Page, method: string, path: RegExp) {
  const sent: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (request.method() === method && url.origin === API && path.test(url.pathname)) sent.push(url.pathname);
  });
  return sent;
}

/** GETs matching `path` answer 503 until `restore`; `failed()` counts them. */
async function failReads(page: Page, path: RegExp) {
  let failed = 0;
  const match = (url: URL) => url.origin === API && path.test(url.pathname);
  const handler = (route: Route) => {
    if (route.request().method() !== "GET") return route.fallback();
    failed++;
    return route.fulfill({ status: 503, headers: CORS, json: { message: "Controlled read failure" } });
  };
  await page.route(match, handler);
  return { failed: () => failed, restore: () => page.unroute(match, handler) };
}

async function maskedPasswordDialog(page: Page) {
  const dialog = page.getByRole("dialog", { name: /^Temporary password for/ });
  await dialog.locator("code").evaluate((code) => { code.textContent = "••••••••"; });
  return dialog;
}

const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true }).click();
const notBody = (page: Page) => expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");

async function openSettings(page: Page, name: string) {
  await page.goto("/settings");
  await tab(page, name);
}

async function userAction(page: Page, name: string, action: string) {
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

test("H1: New user, New tenant and a reference row send one request per triple submit", async () => {
  await openSettings(admin, "Users");
  const users = requests(admin, "POST", /^\/users$/);
  await admin.getByRole("button", { name: "New user" }).click();
  const dialog = admin.getByRole("dialog", { name: "New user" });
  await dialog.getByLabel("First name").fill("Triple");
  await dialog.getByLabel("Last name").fill("Probe");
  await dialog.getByLabel("Role").selectOption("VIEWER");
  await dialog.getByLabel("Username").fill("triple-probe");
  await dialog.locator("form").evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); form.requestSubmit(); });
  await (await maskedPasswordDialog(admin)).getByRole("button", { name: "Done" }).click();
  expect(users).toHaveLength(1);

  await tab(admin, "Reference data");
  await admin.getByRole("button", { name: "Sales teams", exact: true }).click();
  const teams = requests(admin, "POST", /^\/sales-teams$/);
  await admin.getByRole("button", { name: "New sales team" }).click();
  const team = admin.getByRole("dialog");
  await team.getByLabel("Name").fill("Triple Team");
  await team.locator("form").evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); form.requestSubmit(); });
  await expect(team).toBeHidden();
  expect(teams).toHaveLength(1);
  const stored = await api<{ name: string }[]>("admin", "GET", "/sales-teams?includeInactive=true");
  expect(stored.filter((t) => t.name === "Triple Team")).toHaveLength(1);

  await root.goto("/tenants");
  const tenants = requests(root, "POST", /^\/tenants$/);
  await root.getByRole("button", { name: "New tenant" }).click();
  const tenant = root.getByRole("dialog", { name: "New tenant" });
  await tenant.getByLabel("Name", { exact: true }).fill("Triple MSP");
  await tenant.getByLabel("Slug").fill("triple-msp");
  await tenant.locator("form").evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); form.requestSubmit(); });
  await expect(tenant).toBeHidden();
  expect(tenants).toHaveLength(1);
});

test("H2/H4: Reset password asks first, then returns focus to the row's actions", async () => {
  await openSettings(admin, "Users");
  const resets = requests(admin, "POST", /\/reset-password$/);
  const actions = admin.getByRole("button", { name: "Actions for Reset Probe" });
  await userAction(admin, "Reset Probe", "Reset password");
  const confirm = admin.getByRole("alertdialog", { name: "Reset the password of Reset Probe?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(actions).toBeFocused();
  expect(resets).toHaveLength(0);

  await userAction(admin, "Reset Probe", "Reset password");
  await confirm.getByRole("button", { name: "Reset password" }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); b.click(); });
  await (await maskedPasswordDialog(admin)).getByRole("button", { name: "Done" }).click();
  expect(resets).toHaveLength(1);
  await expect(actions).toBeFocused();
});

test("H2: Deactivate asks first and sends one request", async () => {
  await openSettings(admin, "Users");
  const patches = requests(admin, "PATCH", /^\/users\//);
  await userAction(admin, "Leaving Probe", "Deactivate");
  const confirm = admin.getByRole("alertdialog", { name: "Deactivate Leaving Probe?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  expect(patches).toHaveLength(0);
  await userAction(admin, "Leaving Probe", "Deactivate");
  await confirm.getByRole("button", { name: "Deactivate" }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); b.click(); });
  await expect(confirm).toBeHidden();
  expect(patches).toHaveLength(1);
  await expect(admin.getByRole("button", { name: "Actions for Leaving Probe" })).toBeFocused();
  const users = await api<{ username: string; isActive: boolean }[]>("admin", "GET", "/users");
  expect(users.find((u) => u.username === "probe-leaving")?.isActive).toBe(false);
});

test("H2: removing the logo asks first, sends one request and focuses Upload logo", async () => {
  await openSettings(admin, "Tenant");
  await admin.getByLabel("Logo file").setInputFiles(png);
  await expect(admin.getByText("Logo uploaded")).toBeVisible();
  const deletes = requests(admin, "DELETE", /\/logo$/);
  await admin.getByRole("button", { name: "Remove" }).click();
  const confirm = admin.getByRole("alertdialog", { name: "Remove the logo?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  expect(deletes).toHaveLength(0);
  await admin.getByRole("button", { name: "Remove" }).click();
  await confirm.getByRole("button", { name: "Remove logo" }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); b.click(); });
  await expect(admin.getByText("No logo: Nexus shows")).toBeVisible();
  expect(deletes).toHaveLength(1);
  await expect(admin.getByRole("button", { name: "Upload logo" })).toBeFocused();
});

test("H3: failed Users, Tenant, Role access and province reads offer Retry and recover", async () => {
  for (const [name, path, recovered] of [
    ["Users", /^\/users$/, "Ana Lopez"],
    ["Tenant", /^\/tenants\/[^/]+$/, "Slug: demo-msp"],
    ["Role access", /^\/role-restrictions$/, "Switch a module off"],
  ] as const) {
    const fail = await failReads(admin, path);
    await openSettings(admin, name);
    const panel = admin.getByRole("tabpanel", { name });
    await expect(panel.getByRole("alert")).toContainText("Controlled read failure");
    await fail.restore();
    await panel.getByRole("button", { name: "Retry" }).click();
    await expect(panel.getByText(recovered).first()).toBeVisible();
    await notBody(admin);
  }

  const provinces = await failReads(admin, /^\/locations$/);
  await openSettings(admin, "Tenant");
  const area = admin.getByRole("group", { name: "Service area" });
  await expect(area.getByRole("alert")).toContainText("Controlled read failure");
  await provinces.restore();
  await area.getByRole("button", { name: "Retry" }).click();
  await expect(area.getByRole("checkbox", { name: "Cavite", exact: true })).toBeVisible();
  await expect(admin.getByRole("button", { name: "Save settings" })).toBeEnabled();
});

test("H3: a failed Tenants list offers Retry", async () => {
  const fail = await failReads(root, /^\/tenants$/);
  await root.goto("/tenants");
  await expect(root.getByRole("alert").filter({ hasText: "Controlled read failure" })).toBeVisible();
  await fail.restore();
  await root.getByRole("button", { name: "Retry" }).click();
  await expect(root.getByText("demo-msp")).toBeVisible();
  await notBody(root);
});

test("H4: dialogs opened from menus, the password dialog and refusals keep focus", async () => {
  await openSettings(admin, "Users");
  await userAction(admin, "Ana Lopez", "Edit");
  await expect(admin.getByRole("dialog", { name: "Edit Ana Lopez" })).toBeVisible();
  await admin.keyboard.press("Escape");
  await expect(admin.getByRole("button", { name: "Actions for Ana Lopez" })).toBeFocused();

  const newUser = admin.getByRole("button", { name: "New user" });
  await newUser.click();
  const dialog = admin.getByRole("dialog", { name: "New user" });
  await dialog.getByLabel("First name").fill("Dup");
  await dialog.getByLabel("Last name").fill("User");
  await dialog.getByLabel("Role").selectOption("VIEWER");
  await dialog.getByLabel("Username").fill("dispatch");
  await dialog.getByRole("button", { name: "Create user" }).click();
  await expect(dialog.getByRole("alert")).toContainText("already in use");
  await expect(dialog.getByLabel("Username")).toBeFocused();
  await dialog.getByLabel("Username").fill("focus-probe");
  await dialog.getByRole("button", { name: "Create user" }).click();
  await (await maskedPasswordDialog(admin)).getByRole("button", { name: "Done" }).click();
  await expect(newUser).toBeFocused();

  await root.goto("/tenants");
  await root.getByRole("button", { name: "Actions for Demo MSP" }).click();
  await root.getByRole("menuitem", { name: "Edit", exact: true }).click();
  await expect(root.getByRole("dialog", { name: "Edit Demo MSP" })).toBeVisible();
  await root.keyboard.press("Escape");
  await expect(root.getByRole("button", { name: "Actions for Demo MSP" })).toBeFocused();
});

test("H4: reference rows return focus after Edit, Retry and leaving the list", async () => {
  await api("admin", "POST", "/sales-teams", { name: "Focus Team" });
  await openSettings(admin, "Reference data");
  await admin.getByRole("button", { name: "Sales teams", exact: true }).click();
  const edit = admin.getByRole("button", { name: "Edit Focus Team" });
  await edit.click();
  await admin.keyboard.press("Escape");
  await expect(edit).toBeFocused();

  await edit.click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: "Active" }).uncheck();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).toBeHidden();
  await expect(admin.getByRole("checkbox", { name: "Show inactive" })).toBeFocused();

  const fail = await failReads(admin, /^\/plans$/);
  await admin.reload();
  await tab(admin, "Reference data");
  await expect(admin.getByRole("alert").filter({ hasText: "Controlled read failure" })).toBeVisible();
  await fail.restore();
  await admin.getByRole("button", { name: "Retry" }).click();
  await expect(admin.getByRole("button", { name: "New plan" })).toBeVisible();
  await notBody(admin);
});

test("H5: colour and login errors belong to their fields", async () => {
  await root.goto("/tenants");
  await root.getByRole("button", { name: "New tenant" }).click();
  const dialog = root.getByRole("dialog", { name: "New tenant" });
  const hex = dialog.getByLabel("Brand colour hex");
  for (const [value, message] of [["#ffff00", /hard to read/], ["#12", /#RRGGBB/]] as const) {
    await hex.fill(value);
    await expect(hex).toHaveAttribute("aria-invalid", "true");
    await expect(hex).toHaveAccessibleDescription(message);
  }
  await hex.fill("#163b54");
  await expect(hex).not.toHaveAttribute("aria-invalid", "true");
  await root.keyboard.press("Escape");

  await openSettings(admin, "Users");
  await admin.getByRole("button", { name: "New user" }).click();
  const user = admin.getByRole("dialog", { name: "New user" });
  await user.getByLabel("First name").fill("No");
  await user.getByLabel("Last name").fill("Login");
  await user.getByLabel("Role").selectOption("VIEWER");
  await user.getByRole("button", { name: "Create user" }).click();
  const username = user.getByLabel("Username");
  await expect(username).toHaveAttribute("aria-invalid", "true");
  await expect(username).toHaveAccessibleDescription(/Enter a username or an email/);
  await expect(username).toBeFocused();
  await admin.keyboard.press("Escape");
});

test("review I1: a failed background refetch keeps unsaved Tenant settings edits", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: WEB, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.clock.install();
  try {
    await page.goto("/login");
    await page.getByLabel("Email or username").fill("admin");
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("button", { name: "Collapse or expand the sidebar" }).waitFor();
    await openSettings(page, "Tenant");
    const name = page.getByRole("tabpanel", { name: "Tenant" }).getByLabel("Name", { exact: true });
    await name.fill("Unsaved edit");
    const fail = await failReads(page, /^\/tenants\/[^/]+$/);
    // Past the query's staleTime, a reconnect refetches the tenant; that refetch fails.
    await page.clock.fastForward(60_000);
    await context.setOffline(true);
    await context.setOffline(false);
    await expect.poll(fail.failed).toBeGreaterThan(0);
    // Let the query's retries run out on the installed clock, so the refetch ends in an error.
    for (let i = 0; i < 4; i++) await page.clock.fastForward(30_000);
    await expect.poll(fail.failed).toBeGreaterThan(1);
    await expect(page.getByRole("tabpanel", { name: "Tenant" }).getByText("Controlled read failure")).toBeVisible();
    await expect(name).toHaveValue("Unsaved edit");
    await fail.restore();
  } finally {
    await context.close();
  }
});

test("review: a refused Reset password keeps its confirmation open with one message, then succeeds", async () => {
  await openSettings(admin, "Users");
  const match = (url: URL) => url.origin === API && url.pathname.endsWith("/reset-password");
  const refuse = (route: Route) => route.fulfill({ status: 404, headers: CORS, json: { message: "Controlled refusal" } });
  await admin.route(match, refuse);
  await userAction(admin, "Reset Probe", "Reset password");
  const confirm = admin.getByRole("alertdialog", { name: "Reset the password of Reset Probe?" });
  await confirm.getByRole("button", { name: "Reset password" }).click();
  await expect(confirm.getByRole("alert")).toContainText("Controlled refusal");
  // The refusal is shown once, in the dialog: no toast as well (a toast would appear within this wait).
  await admin.waitForTimeout(1000);
  const toasts = await admin.evaluate(() => [...document.querySelectorAll("[data-sonner-toast]")].filter((t) => t.textContent?.includes("Controlled refusal")).length);
  expect(toasts).toBe(0);
  await admin.unroute(match, refuse);
  await confirm.getByRole("button", { name: "Reset password" }).click();
  await (await maskedPasswordDialog(admin)).getByRole("button", { name: "Done" }).click();
  await expect(admin.getByRole("button", { name: "Actions for Reset Probe" })).toBeFocused();
});

test("review: a taken email marks the Email field", async () => {
  await openSettings(admin, "Users");
  await admin.getByRole("button", { name: "New user" }).click();
  const dialog = admin.getByRole("dialog", { name: "New user" });
  await dialog.getByLabel("First name").fill("Email");
  await dialog.getByLabel("Last name").fill("Clash");
  await dialog.getByLabel("Role").selectOption("VIEWER");
  await dialog.getByLabel("Email").fill("admin@demo.test");
  await dialog.getByRole("button", { name: "Create user" }).click();
  const email = dialog.getByLabel("Email");
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(email).toHaveAccessibleDescription(/already in use/);
  await expect(email).toBeFocused();
  await admin.keyboard.press("Escape");
});

test("F07-01: a reference form whose picker list fails offers Retry and holds saving until it loads", async () => {
  const team = await api<{ id: string }>("admin", "POST", "/sales-teams", { name: "Picker Team" });
  await api("admin", "POST", "/external-agents", { firstName: "Pia", lastName: "Picker", salesTeamId: team.id });
  const fail = await failReads(admin, /^\/sales-teams$/);
  await openSettings(admin, "Reference data");
  await admin.getByRole("button", { name: "External agents", exact: true }).click();

  // Edit: the stored team can't be shown, so the picker and Save wait for the list.
  await admin.getByRole("button", { name: "Edit Pia" }).click();
  const edit = admin.getByRole("dialog", { name: "Edit external agent" });
  await expect(edit.getByRole("alert").filter({ hasText: "Could not load the options for Sales team" })).toBeVisible();
  await expect(edit.getByLabel("Sales team (optional)")).toBeDisabled();
  await expect(edit.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await admin.keyboard.press("Escape");

  await admin.getByRole("button", { name: "New external agent" }).click();
  const dialog = admin.getByRole("dialog", { name: "New external agent" });
  await dialog.getByLabel("First name").fill("Nia");
  await dialog.getByLabel("Last name").fill("Fresh");
  const alert = dialog.getByRole("alert").filter({ hasText: "Could not load the options for Sales team" });
  await expect(alert).toBeVisible();
  await expect(dialog.getByLabel("Sales team (optional)")).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Create" })).toBeDisabled();
  expect(fail.failed()).toBeGreaterThan(0);

  await fail.restore();
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(alert).toBeHidden();
  await expect(dialog.getByLabel("First name")).toBeFocused();
  await dialog.getByLabel("Sales team (optional)").selectOption({ label: "Picker Team" });
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden();
  const agents = await api<{ lastName: string; salesTeamId: string | null }[]>("admin", "GET", "/external-agents?includeInactive=true");
  expect(agents.find((a) => a.lastName === "Fresh")?.salesTeamId).toBe(team.id);

  // Once the list is back, Edit shows the stored team instead of "None".
  await admin.getByRole("button", { name: "Edit Pia" }).click();
  const loaded = admin.getByRole("dialog", { name: "Edit external agent" });
  await expect(loaded.getByLabel("Sales team (optional)")).toBeEnabled();
  await expect(loaded.getByLabel("Sales team (optional)").locator("option:checked")).toHaveText("Picker Team");
  await admin.keyboard.press("Escape");
});
