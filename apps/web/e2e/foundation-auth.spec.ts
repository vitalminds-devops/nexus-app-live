import { expect, test } from "@playwright/test";
import { API, PASSWORD, resetAndSeed, signIn, submitLogin, submitPasswordChange } from "./support";

test.beforeAll(resetAndSeed);

test("lockout refuses the correct password and leaves other accounts usable", async ({ page }) => {
  await page.goto("/login");
  for (let attempt = 0; attempt < 11; attempt++) {
    const response = page.waitForResponse(`${API}/auth/login`);
    await submitLogin(page, "viewer", attempt < 10 ? "Wrong-password-5" : PASSWORD);
    expect((await response).status()).toBe(401);
    await expect(page.getByText("Invalid login or password")).toBeVisible();
  }
  await expect(page).toHaveURL(/\/login$/);
  await submitLogin(page, "dispatch", PASSWORD);
  await expect(page).toHaveURL(/\/dispatch$/);
});

test("signing out ends the browser session on protected pages", async ({ browser }) => {
  const admin = await signIn(browser, "admin");
  try {
    await admin.getByRole("button", { name: /Ana Lopez/ }).click();
    await admin.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(admin).toHaveURL(/\/login$/);
    await admin.goto("/settings");
    await expect(admin).toHaveURL(/\/login$/);
    await admin.reload();
    await expect(admin.getByRole("button", { name: "Sign in" })).toBeVisible();
  } finally {
    await admin.context().close();
  }
});

test("voluntary password changes validate, restore the session, and replace the old password", async ({ browser }) => {
  const dispatch = await signIn(browser, "dispatch");
  const next = "Foundation-test-password-29";
  const menu = dispatch.locator("[data-sidebar=footer]").getByRole("button").first();
  try {
    await menu.click();
    await dispatch.getByRole("menuitem", { name: "Change password" }).click();
    await submitPasswordChange(dispatch, PASSWORD, "short");
    await expect(dispatch.getByText("Password must be at least 12 characters")).toBeVisible();
    await submitPasswordChange(dispatch, PASSWORD, next);
    await expect(dispatch).toHaveURL(/\/dispatch$/);
    await dispatch.reload();
    await expect(menu).toBeVisible();
    await menu.click();
    await dispatch.getByRole("menuitem", { name: "Sign out" }).click();
    await submitLogin(dispatch, "dispatch", PASSWORD);
    await expect(dispatch.getByText("Invalid login or password")).toBeVisible();
    await submitLogin(dispatch, "dispatch", next);
    await expect(dispatch).toHaveURL(/\/dispatch$/);
  } finally {
    await dispatch.context().close();
  }
});
