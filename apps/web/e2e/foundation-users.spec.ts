import { expect, test, type Page } from "@playwright/test";
import { WEB, resetAndSeed, signIn, submitLogin, submitPasswordChange } from "./support";

test.beforeAll(resetAndSeed);
test.use({ trace: "off", screenshot: "off", video: "off" });

async function takeTemporaryPassword(page: Page) {
  const dialog = page.getByRole("dialog", { name: /^Temporary password for/ });
  const password = await dialog.locator("code").evaluate((code) => {
    const value = code.textContent ?? "";
    code.textContent = "••••••••";
    return value;
  });
  await dialog.getByRole("button", { name: "Done" }).click();
  return password;
}

async function chooseUserAction(page: Page, name: string, action: string) {
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

test("a tenant admin can create, edit, reset, and deactivate a technician", async ({ browser, page }) => {
  const admin = await signIn(browser, "admin");
  const username = "foundation-tech";
  const firstPassword = "First-field-password-7";
  const secondPassword = "Next-field-password-8";
  try {
    await admin.goto("/settings");
    await admin.getByRole("button", { name: "New user" }).click();
    await admin.getByLabel("First name").fill("Paolo");
    await admin.getByLabel("Last name").fill("Santos");
    await admin.getByRole("dialog").getByLabel("Role").selectOption("TECHNICIAN");
    await admin.getByLabel("Username").fill(username);
    await admin.getByRole("button", { name: "Create user" }).click();
    const initialPassword = await takeTemporaryPassword(admin);

    await chooseUserAction(admin, "Paolo Santos", "Edit");
    await admin.getByLabel("First name").fill("Mario");
    await admin.getByRole("button", { name: "Save", exact: true }).click();
    await expect(admin.getByRole("button", { name: "Actions for Mario Santos" })).toBeVisible();
    await admin.reload();
    await expect(admin.getByRole("button", { name: "Actions for Mario Santos" })).toBeVisible();

    await page.goto("/login");
    await submitLogin(page, username, initialPassword);
    await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
    await page.goto("/today");
    await expect(page).toHaveURL(/\/change-password$/);
    await submitPasswordChange(page, initialPassword, "short");
    await expect(page.getByText("Password must be at least 12 characters")).toBeVisible();
    await submitPasswordChange(page, initialPassword, firstPassword);
    await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();

    await chooseUserAction(admin, "Mario Santos", "Reset password");
    await admin.getByRole("alertdialog").getByRole("button", { name: "Reset password" }).click();
    const resetPassword = await takeTemporaryPassword(admin);
    await page.reload();
    await expect(page).toHaveURL(/\/login$/);
    await submitLogin(page, username, firstPassword);
    await expect(page.getByText("Invalid login or password")).toBeVisible();
    await submitLogin(page, username, resetPassword);
    await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
    await submitPasswordChange(page, resetPassword, secondPassword);
    await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
    const loginCheck = await browser.newPage({ baseURL: WEB });
    try {
      await loginCheck.goto("/login");
      await submitLogin(loginCheck, username, resetPassword);
      await expect(loginCheck.getByText("Invalid login or password")).toBeVisible();
    } finally {
      await loginCheck.close();
    }

    await chooseUserAction(admin, "Mario Santos", "Deactivate");
    await admin.getByRole("alertdialog").getByRole("button", { name: "Deactivate" }).click();
    await expect(admin.getByText("Mario Santos deactivated")).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/login$/);
    await submitLogin(page, username, secondPassword);
    await expect(page.getByText("Invalid login or password")).toBeVisible();
  } finally {
    await admin.context().close();
  }
});
