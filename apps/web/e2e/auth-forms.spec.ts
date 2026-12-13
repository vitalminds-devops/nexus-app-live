import { expect, test, type Page } from "@playwright/test";
import { API, PASSWORD, captureFailures, resetAndSeed, signIn, submitPasswordChange } from "./support";

// Phase 04A (UX-09, G16): auth form errors sit next to their field, are announced, and keep keyboard focus in the form.
test.beforeAll(resetAndSeed);
captureFailures();

const setValue = (page: Page, label: string, value: string) =>
  page.getByLabel(label, { exact: true }).evaluate((input: HTMLInputElement, v) => { input.value = v; }, value);

test("empty sign-in marks both fields without calling the API", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calls: string[] = [];
  page.on("request", (r) => r.url() === `${API}/auth/login` && calls.push(r.url()));
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in" }).click();

  const login = page.getByLabel("Email or username");
  const password = page.getByLabel("Password", { exact: true });
  await expect(login).toHaveAttribute("aria-invalid", "true");
  await expect(login).toHaveAccessibleDescription("Enter your email or username");
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAccessibleDescription("Enter your password");
  await expect(login).toBeFocused();
  expect(calls).toEqual([]);

  // Correcting one field clears its error on the next attempt and focuses the one still empty.
  await login.fill("viewer");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(login).not.toHaveAttribute("aria-invalid", "true");
  await expect(password).toBeFocused();
  expect(calls).toEqual([]);
});

test("rejected credentials keep focus in the form", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email or username").fill("viewer");
  await setValue(page, "Password", "Wrong-password-5");
  await page.getByRole("button", { name: "Sign in" }).focus();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("alert").filter({ hasText: "Invalid login or password" })).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
  await expect(page.getByLabel("Email or username")).toHaveValue("viewer");
});

test("a network failure is announced without marking the fields invalid", async ({ page }) => {
  await page.goto("/login");
  await page.route(`${API}/auth/login`, (route) => route.abort());
  await page.getByLabel("Email or username").fill("viewer");
  await setValue(page, "Password", PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).focus();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("alert").filter({ hasText: "Cannot reach the server. Try again." })).toBeVisible();
  await expect(page.getByLabel("Email or username")).not.toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
});

test.describe("change password", () => {
  test("a mismatched confirmation is reported on the confirm field", async ({ browser }) => {
    const page = await signIn(browser, "inventory", { width: 390, height: 844 });
    try {
      await page.goto("/change-password");
      const calls: string[] = [];
      page.on("request", (r) => r.url() === `${API}/auth/change-password` && calls.push(r.url()));
      await setValue(page, "Current password", PASSWORD);
      await setValue(page, "New password", "Phase-04a-check-1234");
      await setValue(page, "Confirm new password", "Phase-04a-check-9999");
      await page.getByRole("button", { name: "Save password" }).focus();
      await page.keyboard.press("Enter");

      const confirm = page.getByLabel("Confirm new password", { exact: true });
      await expect(confirm).toHaveAttribute("aria-invalid", "true");
      await expect(confirm).toHaveAccessibleDescription("The new passwords do not match.");
      await expect(confirm).toBeFocused();
      expect(calls).toEqual([]);
    } finally {
      await page.context().close();
    }
  });

  test("a server refusal is announced and focus returns to the form", async ({ browser }) => {
    const page = await signIn(browser, "inventory");
    try {
      await page.goto("/change-password");
      await page.getByRole("button", { name: "Save password" }).focus();
      await submitPasswordChange(page, "Not-the-password-1", "Phase-04a-check-1234");
      await expect(page.getByRole("alert").filter({ hasText: "Current password is incorrect" })).toBeVisible();
      await expect(page.getByLabel("Current password", { exact: true })).toBeFocused();
      await expect(page).toHaveURL(/\/change-password$/);
    } finally {
      await page.context().close();
    }
  });

  test("shows a status while the session restores", async ({ browser }) => {
    const page = await signIn(browser, "inventory");
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    try {
      await page.route(`${API}/auth/refresh`, async (route) => { await held; await route.continue(); });
      await page.goto("/change-password");
      await expect(page.getByRole("status").filter({ hasText: "Checking your session…" })).toBeVisible();
      release();
      await expect(page.getByRole("button", { name: "Save password" })).toBeVisible();
      await expect(page.getByRole("status").filter({ hasText: "Checking your session…" })).toHaveCount(0);
    } finally {
      release();
      await page.context().close();
    }
  });
});
