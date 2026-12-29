import { expect, test, type Locator, type Page } from "@playwright/test";
import { apiCall, captureFailures, counter, pickDay, resetAndSeed, signIn, tokenFor, triple } from "./support";

captureFailures();
test.use({ actionTimeout: 10_000 });
test.beforeEach(() => resetAndSeed());
test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const CHECK = "**/customers/duplicate-check";
// The rule compares dates only, so a recent birthday saves paging the calendar back decades.
const day = new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10);
const maria = { firstName: "Maria", lastName: "Santos", mobileNumber: "09171234567", birthday: day };

const warning = (page: Page) => page.getByRole("alertdialog", { name: "Possible existing customer" });
const saveButton = (dialog: Locator) => dialog.getByRole("button", { name: "Save", exact: true });

/** Waits for the warning, whose first focus is Back to form, and reaches the match by keyboard. */
async function focusUse(page: Page) {
  const use = warning(page).getByRole("button", { name: "Use this customer: Maria Santos" });
  await expect(warning(page).getByRole("button", { name: "Back to form" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(use).toBeFocused();
  return use;
}

async function seedCustomer(as: string, body: object = maria) {
  return apiCall<{ id: string }>("POST", "/customers", await tokenFor(as), body);
}
async function santos() {
  return apiCall<{ id: string }[]>("GET", "/customers?q=Santos", await tokenFor("admin"));
}

async function fillPerson(page: Page, dialog: Locator, person: Partial<typeof maria> = {}) {
  const p = { ...maria, ...person };
  await dialog.getByLabel("First name").fill(p.firstName);
  await dialog.getByLabel("Last name").fill(p.lastName);
  if (p.mobileNumber) await dialog.getByLabel("Mobile number").fill(p.mobileNumber);
  if (p.birthday) await pickDay(page, "Birthday", p.birthday);
}

async function openCustomerForm(page: Page) {
  await page.goto("/customers");
  await page.getByRole("button", { name: "New customer" }).click();
  return page.getByRole("dialog", { name: "New customer" });
}

for (const scheme of ["light", "dark"] as const) {
  test(`New customer warns about a probable duplicate and can still save it (${scheme})`, async ({ browser }) => {
    await seedCustomer("admin");
    const page = await signIn(browser, "admin");
    await page.emulateMedia({ colorScheme: scheme });
    const form = await openCustomerForm(page);
    await fillPerson(page, form, { firstName: "MARÍA", mobileNumber: "+63 917 123 4567" });
    await saveButton(form).click();

    const warn = warning(page);
    await expect(warn).toContainText("Maria Santos");
    await expect(warn).toContainText("No account yet");
    await expect(warn).toContainText("4567");
    await expect(warn).not.toContainText("917"); // only the last four digits
    await expect(warn.getByRole("button", { name: "Back to form" })).toBeFocused();
    await page.screenshot({ path: test.info().outputPath(`duplicate-${scheme}.png`), animations: "disabled" });

    await page.keyboard.press("Escape");
    await expect(warn).toBeHidden();
    await expect(form.getByLabel("First name")).toBeFocused();
    await expect(form.getByLabel("First name")).toHaveValue("MARÍA");
    expect(await santos()).toHaveLength(1);

    const saves = counter(page, "POST", /^\/customers$/);
    await saveButton(form).click();
    // Two clicks before React can re-render.
    await warn.getByRole("button", { name: "Save as new anyway" }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
    await expect(page.getByText("Customer created")).toBeVisible();
    await expect(form).toBeHidden();
    expect(saves).toHaveLength(1);
    expect(await santos()).toHaveLength(2);
  });

  test(`Use this customer opens the existing customer by keyboard (${scheme})`, async ({ browser }) => {
    await seedCustomer("admin");
    const page = await signIn(browser, "admin");
    await page.emulateMedia({ colorScheme: scheme });
    const heading = page.getByRole("heading", { name: "Maria Santos" });
    // The second round starts with that customer's detail already open.
    for (const alreadyOpen of [false, true]) {
      if (!alreadyOpen) await page.goto("/customers");
      await expect(heading).toHaveCount(alreadyOpen ? 1 : 0);
      await page.getByRole("button", { name: "New customer" }).click();
      const form = page.getByRole("dialog", { name: "New customer" });
      await fillPerson(page, form);
      await saveButton(form).click();
      await focusUse(page);
      await page.screenshot({ path: test.info().outputPath(`use-${scheme}.png`), animations: "disabled" });
      await page.keyboard.press("Enter");
      await expect(form).toBeHidden();
      await expect(heading).toBeFocused();
    }
    expect(await santos()).toHaveLength(1);
  });
}

test("five matches fit a phone and stay reachable", async ({ browser }) => {
  for (let i = 0; i < 5; i++) await seedCustomer("admin", { ...maria, accountNumber: `ACCT-${i}` });
  const page = await signIn(browser, "admin", { width: 360, height: 640 });
  const form = await openCustomerForm(page);
  await fillPerson(page, form);
  await saveButton(form).click();
  const warn = warning(page);
  await expect(warn.getByRole("listitem")).toHaveCount(5);
  await expect(warn.getByRole("button", { name: "Save as new anyway" })).toBeInViewport({ ratio: 1 });
  await expect(warn.getByRole("heading")).toBeInViewport({ ratio: 1 });
  const last = warn.getByRole("listitem").last().getByRole("button");
  await last.focus();
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(last).toHaveAccessibleDescription(/ACCT-0/);
  await page.screenshot({ path: test.info().outputPath("phone.png"), animations: "disabled" });
});

for (const failure of ["network", "500"] as const) {
  test(`a failed check (${failure}) does not block saving a customer`, async ({ browser }) => {
    await seedCustomer("admin");
    const page = await signIn(browser, "admin");
    const checks = counter(page, "POST", /duplicate-check$/);
    await page.route(CHECK, async (route) => {
      if (failure === "network") return route.abort("failed");
      await route.fulfill({ response: await route.fetch(), status: 500, json: { message: "Internal server error" } });
    });
    const form = await openCustomerForm(page);
    await fillPerson(page, form);
    await saveButton(form).click();
    await expect(page.getByText("Customer created")).toBeVisible();
    await expect(warning(page)).toBeHidden();
    expect(checks).toHaveLength(1);
    expect(await santos()).toHaveLength(2);
  });
}

test("a check held up by a slow token refresh gives up after 5 seconds and the customer still saves", async ({ browser }) => {
  await seedCustomer("admin");
  const page = await signIn(browser, "admin");
  const checks = counter(page, "POST", /duplicate-check$/);
  // The check is refused as expired, and the refresh that follows takes 8 seconds.
  await page.route(CHECK, (route) => route.fulfill({ status: 401, json: { message: "Unauthorized" } }));
  await page.route("**/auth/refresh", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 8000));
    await route.continue().catch(() => undefined);
  });
  const form = await openCustomerForm(page);
  await fillPerson(page, form);
  const started = Date.now();
  await saveButton(form).click();
  await expect(page.getByText("Customer created")).toBeVisible({ timeout: 12_000 });
  expect(Date.now() - started).toBeGreaterThanOrEqual(4_500);
  expect(Date.now() - started).toBeLessThan(8_000);
  await expect(warning(page)).toBeHidden();
  expect(checks).toHaveLength(1);
  expect(await santos()).toHaveLength(2);
});

test("no check without a mobile or a birthday", async ({ browser }) => {
  await seedCustomer("admin");
  const page = await signIn(browser, "admin");
  const checks = counter(page, "POST", /duplicate-check$/);
  for (const missing of [{ mobileNumber: "" }, { birthday: "" }]) {
    const form = await openCustomerForm(page);
    await fillPerson(page, form, missing);
    await saveButton(form).click();
    await expect(form).toBeHidden();
  }
  expect(checks).toHaveLength(0);
  expect(await santos()).toHaveLength(3);
});

test("a repeated submit sends one check and one save, and the form cannot be dismissed while checking", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  const checks = counter(page, "POST", /duplicate-check$/);
  const saves = counter(page, "POST", /^\/customers$/);
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(CHECK, async (route) => {
    await held;
    await route.continue();
  });
  const form = await openCustomerForm(page);
  await fillPerson(page, form);
  await triple(form.locator("form"));
  await expect(form.getByRole("button", { name: "Checking…" })).toBeDisabled();
  await expect(form.getByRole("button", { name: "Cancel" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(form).toBeVisible();
  expect(saves).toHaveLength(0);
  release();
  await expect(page.getByText("Customer created")).toBeVisible();
  expect(checks).toHaveLength(1);
  expect(saves).toHaveLength(1);
  expect(await santos()).toHaveLength(1);
});

async function openProspectForm(page: Page) {
  await page.goto("/sales");
  await page.getByRole("button", { name: "New lead" }).click();
  const dialog = page.getByRole("dialog", { name: "New lead" });
  await dialog.getByRole("button", { name: "Add a new prospect" }).click();
  return dialog;
}

for (const scheme of ["light", "dark"] as const) {
  test(`New lead warns about a probable duplicate, and Use this customer selects it (${scheme})`, async ({ browser }) => {
    const { id } = await seedCustomer("admin");
    const page = await signIn(browser, "sales-support");
    await page.emulateMedia({ colorScheme: scheme });
    const dialog = await openProspectForm(page);
    await fillPerson(page, dialog, { mobileNumber: "639171234567" });
    await dialog.getByLabel("Remarks").fill("Called twice");
    await saveButton(dialog).click();
    await focusUse(page);
    await page.screenshot({ path: test.info().outputPath(`lead-${scheme}.png`), animations: "disabled" });
    await page.keyboard.press("Enter");
    await expect(warning(page)).toBeHidden();
    await expect(dialog.getByLabel("First name")).toBeHidden();
    await expect(dialog).toContainText("Maria Santos");
    await expect(dialog.getByLabel("Remarks")).toHaveValue("Called twice");
    await expect(saveButton(dialog)).toBeFocused();
    await page.screenshot({ path: test.info().outputPath(`lead-selected-${scheme}.png`), animations: "disabled" });

    const saved = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/leads");
    await page.keyboard.press("Enter");
    expect((await (await saved).json()) as object).toMatchObject({ customerId: id, remarks: "Called twice" });
    await expect(dialog).toBeHidden();
    expect(await santos()).toHaveLength(1);
  });

  test(`a Sales Agent is told when a match is not theirs to open, and can still save (${scheme})`, async ({ browser }) => {
    await seedCustomer("admin");
    const page = await signIn(browser, "sales");
    await page.emulateMedia({ colorScheme: scheme });
    const dialog = await openProspectForm(page);
    await fillPerson(page, dialog);
    await saveButton(dialog).click();
    const warn = warning(page);
    const use = await focusUse(page);
    await page.keyboard.press("Enter");
    await expect(warn.getByRole("alert")).toHaveText("Could not open that customer. You may not have access to it.");
    await expect(use).toBeFocused();
    await page.screenshot({ path: test.info().outputPath(`no-access-${scheme}.png`), animations: "disabled" });

    await warn.getByRole("button", { name: "Back to form" }).click();
    await expect(warn).toBeHidden();
    await expect(dialog.getByLabel("First name")).toBeFocused();
    await expect(dialog.getByLabel("Last name")).toHaveValue("Santos");
    expect(await santos()).toHaveLength(1);

    const prospects = counter(page, "POST", /^\/leads\/prospect$/);
    await saveButton(dialog).click();
    await warn.getByRole("button", { name: "Save as new anyway" }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
    await expect(dialog).toBeHidden();
    expect(prospects).toHaveLength(1);
    expect(await santos()).toHaveLength(2);
  });
}

test("a lead retry after a lost response does not warn about its own save", async ({ browser }) => {
  const page = await signIn(browser, "sales");
  const checks = counter(page, "POST", /duplicate-check$/);
  let attempts = 0;
  await page.route("**/leads/prospect", async (route) => {
    if (route.request().method() !== "POST" || ++attempts > 1) return route.continue();
    expect((await route.fetch()).status()).toBe(201);
    await route.abort("failed");
  });
  const dialog = await openProspectForm(page);
  await fillPerson(page, dialog);
  await saveButton(dialog).click();
  await expect(dialog.getByText("Could not save the lead")).toBeVisible();
  await saveButton(dialog).click();
  await expect(dialog).toBeHidden();
  expect(attempts).toBe(2);
  expect(checks).toHaveLength(1);
  expect(await santos()).toHaveLength(1);
});

test("a failed check does not block saving a lead", async ({ browser }) => {
  await seedCustomer("admin");
  const page = await signIn(browser, "sales");
  const checks = counter(page, "POST", /duplicate-check$/);
  await page.route(CHECK, (route) => route.abort("failed"));
  const dialog = await openProspectForm(page);
  await fillPerson(page, dialog);
  await saveButton(dialog).click();
  await expect(dialog).toBeHidden();
  expect(checks).toHaveLength(1);
  expect(await santos()).toHaveLength(2);
});

test("a repeated lead submit sends one check and one save, and the form cannot be dismissed while checking", async ({ browser }) => {
  const page = await signIn(browser, "sales");
  const checks = counter(page, "POST", /duplicate-check$/);
  const saves = counter(page, "POST", /^\/leads\/prospect$/);
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(CHECK, async (route) => {
    await held;
    await route.continue();
  });
  const dialog = await openProspectForm(page);
  await fillPerson(page, dialog);
  await triple(dialog.locator("form"));
  await expect(dialog.getByRole("button", { name: "Checking…" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  expect(saves).toHaveLength(0);
  release();
  await expect(dialog).toBeHidden();
  expect(checks).toHaveLength(1);
  expect(saves).toHaveLength(1);
  expect(await santos()).toHaveLength(1);
});
