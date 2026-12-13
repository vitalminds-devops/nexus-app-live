import { expect, test } from "@playwright/test";
import { API, PASSWORD, captureFailures, resetAndSeed, signIn } from "./support";

captureFailures();

test.beforeAll(async () => {
  await resetAndSeed();
});

for (const view of [
  { username: "admin", width: 320, canEdit: true, mobile: true },
  { username: "admin", width: 360, canEdit: true, mobile: true },
  { username: "admin", width: 390, canEdit: true, mobile: true },
  { username: "viewer", width: 1440, canEdit: false, mobile: false },
] as const) {
  test(`Customers opens and restores keyboard focus for ${view.username} at ${view.width}px`, async ({ browser }) => {
    const page = await signIn(browser, view.username, { width: view.width, height: 900 });
    try {
      await page.goto("/customers");
      await page.getByRole("textbox", { name: "Search customers" }).fill("Jose");
      const status = page.getByRole("combobox", { name: "Status" });
      const open = page.getByRole("button", { name: /Jose Rizal/ });
      await expect(open).toBeVisible();
      await status.focus();
      await page.keyboard.press("Tab");
      await expect(open).toBeFocused();
      await page.keyboard.press("Enter");
      const detail = view.mobile ? page.getByRole("dialog", { name: /Jose Rizal/ }) : page.getByRole("complementary", { name: /Jose Rizal/ });
      await expect(detail).toBeVisible();
      await expect(detail.getByRole("heading", { name: "Jose Rizal" })).toBeFocused();
      await expect(detail.getByRole("tab", { name: "KYC" })).toHaveCount(view.canEdit ? 1 : 0);
      const close = detail.getByRole("button", { name: "Close", exact: true });
      const edit = detail.getByRole("button", { name: "Edit customer" });
      await expect(edit).toHaveCount(view.canEdit ? 1 : 0);
      if (view.canEdit) {
        await expect(edit).toBeVisible();
        const bounds = await edit.boundingBox();
        const closeBounds = await close.boundingBox();
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(closeBounds!.x);
      }
      if (view.mobile) {
        await page.keyboard.press("Escape");
      } else {
        await close.focus();
        await page.keyboard.press("Enter");
      }
      await expect(detail).toHaveCount(0);
      await expect(open).toBeFocused();
    } finally {
      await page.context().close();
    }
  });
}

test("Customers announces loading, retries a failed read, and distinguishes empty results", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    await page.clock.install();
    let refuse = true;
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    await page.route((url) => url.origin === API && url.pathname === "/customers", async (route) => {
      if (!refuse) return route.continue();
      await pending;
      return route.fulfill({ status: 503, json: { message: "Controlled customer read failure" } });
    });

    await page.goto("/customers");
    try {
      await expect(page.getByRole("status").filter({ hasText: "Loading customers" })).toBeVisible();
    } finally {
      release();
    }
    const error = page.getByRole("alert").filter({ hasText: "Could not load customers" });
    await expect(error).toBeVisible();
    refuse = false;
    await error.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByRole("textbox", { name: "Search customers" })).toBeFocused();
    await expect(page.getByRole("row", { name: /Jose Rizal/ })).toBeVisible();
    const search = page.getByRole("textbox", { name: "Search customers" });
    await search.fill("NoSuchSyntheticCustomer");
    await expect(page.getByText("No customer matches these filters.")).toBeVisible();
    await expect(search).toBeFocused();
    await search.fill("");
    await expect(page.getByRole("row", { name: /Jose Rizal/ })).toBeVisible();
    await page.clock.fastForward(31_000);
    refuse = true;
    await search.fill("NoSuchSyntheticCustomer");
    await expect(error).toBeVisible();
    await expect(page.getByText("No customer matches these filters.")).toHaveCount(0);
  } finally {
    await page.context().close();
  }
});

test("Communication customer search commits a result by keyboard and returns focus when changing it", async ({ browser }) => {
  const page = await signIn(browser, "care");
  try {
    await page.goto("/business-center");
    await page.getByRole("button", { name: "New communication log" }).click();
    const dialog = page.getByRole("dialog", { name: "New communication log" });
    const input = dialog.getByRole("combobox", { name: "Customer" });
    await expect(input).toBeVisible();
    let releaseSearch!: () => void;
    const pendingSearch = new Promise<void>((resolve) => { releaseSearch = resolve; });
    const isCustomerSearch = (url: URL) => url.origin === API && url.pathname === "/customers";
    await page.route(isCustomerSearch, async (route) => {
      const query = new URL(route.request().url()).searchParams.get("q");
      if (query === "NoSuchSyntheticCustomer") await pendingSearch;
      if (query === "Refused fixture") {
        return route.fulfill({ status: 400, json: { message: "Controlled picker refusal" } });
      }
      return route.continue();
    });
    await input.fill("NoSuchSyntheticCustomer");
    try {
      await expect(dialog.getByRole("status").filter({ hasText: "Searching customers" })).toBeVisible();
    } finally {
      releaseSearch();
    }
    await expect(dialog.getByRole("status").filter({ hasText: "No customers match." })).toBeVisible();
    await input.fill("Refused fixture");
    await expect(dialog.getByRole("alert").filter({ hasText: "Controlled picker refusal" })).toBeVisible();
    await input.fill("Maria");
    await expect(dialog.getByRole("option", { name: /^Maria Dela Cruz/ })).toBeVisible();
    await input.press("ArrowDown");
    await input.press("Enter");
    await expect(dialog.getByText(/^Maria Dela Cruz/)).toBeVisible();
    const change = dialog.getByRole("button", { name: "Change" });
    await change.focus();
    await page.keyboard.press("Enter");
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("Maria");
  } finally {
    await page.context().close();
  }
});

test("Deactivation cancellation returns focus and a refused change stays in the confirmation", async ({ browser }) => {
  const page = await signIn(browser, "root");
  try {
    await page.goto("/tenants");
    const actions = page.getByRole("button", { name: "Actions for Demo MSP" });
    const confirmation = page.getByRole("alertdialog", { name: "Deactivate Demo MSP?" });
    let patchAttempts = 0;
    let releasePatch!: () => void;
    const pendingPatch = new Promise<void>((resolve) => { releasePatch = resolve; });
    await page.route((url) => url.origin === API && /^\/tenants\/[^/]+$/.test(url.pathname), async (route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      patchAttempts++;
      await pendingPatch;
      return route.fulfill({ status: 409, json: { message: "Controlled deactivation refusal" } });
    });

    await actions.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Deactivate" }).press("Enter");
    await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(confirmation).toHaveCount(0);
    await expect(actions).toBeFocused();
    expect(patchAttempts).toBe(0);

    await actions.click();
    await page.getByRole("menuitem", { name: "Deactivate" }).click();
    const deactivate = confirmation.getByRole("button", { name: "Deactivate", exact: true });
    try {
      await deactivate.click();
      await expect(confirmation.getByRole("button", { name: /^Deactivating/ })).toBeDisabled();
      await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeDisabled();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Enter");
      await expect(confirmation).toBeVisible();
    } finally {
      releasePatch();
    }
    await expect(confirmation.getByRole("alert")).toContainText("Controlled deactivation refusal");
    expect(patchAttempts).toBe(1);
    await confirmation.getByRole("button", { name: "Cancel" }).click();
    await expect(actions).toBeFocused();
    await expect(page.getByRole("row", { name: /Demo MSP/ }).getByText("Active", { exact: true })).toBeVisible();
  } finally {
    await page.context().close();
  }
});


test("Password visibility keeps the login value and Enter on the toggle does not submit", async ({ page }) => {
  await page.goto("/login");
  const password = page.getByLabel("Password", { exact: true });
  await page.getByLabel("Email or username").fill("admin");
  await password.fill(PASSWORD);
  await page.keyboard.press("Tab");
  const show = page.getByRole("button", { name: "Show password" });
  await expect(show).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue(PASSWORD);
  await expect(page).toHaveURL(/\/login$/);
  await page.keyboard.press("Space");
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});

test("Customers preserves the server cursor and resets it when filters change", async ({ browser, request }) => {
  const login = await request.post(`${API}/auth/login`, { data: { login: "admin", password: PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = await login.json();
  for (let index = 0; index < 23; index++) {
    const created = await request.post(`${API}/customers`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: { firstName: "Cursor", lastName: `Fixture ${index}` },
    });
    expect(created.ok()).toBeTruthy();
  }
  const page = await signIn(browser, "admin");
  try {
    await page.goto("/customers");
    const navigation = page.getByRole("navigation", { name: "Pagination" });
    await expect(navigation.getByRole("button", { name: "Previous" })).toBeDisabled();
    const nextRead = page.waitForRequest((incoming) => {
      const url = new URL(incoming.url());
      return url.origin === API && url.pathname === "/customers" && url.searchParams.has("after");
    });
    await navigation.getByRole("button", { name: "Next" }).click();
    const { searchParams } = new URL((await nextRead).url());
    expect(searchParams.get("after")).toMatch(/^[\da-f-]{36}$/);
    expect(searchParams.get("limit")).toBe("25");
    await expect(navigation).toContainText("Page 2");
    await expect(navigation.getByRole("button", { name: "Next" })).toBeDisabled();
    await page.getByRole("textbox", { name: "Search customers" }).fill("Jose");
    await expect(page.getByRole("row", { name: /Jose Rizal/ })).toBeVisible();
    await expect(navigation).toHaveCount(0);
  } finally {
    await page.context().close();
  }
});
