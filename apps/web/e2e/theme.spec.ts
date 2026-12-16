import { expect, test, type Page } from "@playwright/test";
import { API, PASSWORD, resetAndSeed, signIn, submitLogin } from "./support";

async function chooseTheme(page: Page, theme: "Light" | "Dark" | "System") {
  await page.getByRole("button", { name: "Change theme" }).click();
  await page.getByRole("menuitemradio", { name: theme, exact: true }).click();
}

test.beforeAll(resetAndSeed);

test("the initial response resolves the system theme without the hydration bundles", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.route(/\/_next\/static\/.*\.js(\?|$)/, (route) => route.abort());
  await page.goto("/login");
  expect(await page.locator("html").evaluate((node) => node.classList.contains("dark"))).toBe(true);
  await expect(page.getByRole("img", { name: "Nexus" })).toHaveAttribute("src", /one-line-light/);
});

test("system preference applies on arrival and follows the OS until overridden", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/login", { waitUntil: "commit" });
  const html = page.locator("html");
  await expect(html).toHaveClass(/\bdark\b/);
  await expect(page.getByRole("img", { name: "Nexus" })).toHaveAttribute("src", /one-line-light/);

  const trigger = page.getByRole("button", { name: "Change theme" });
  await trigger.focus();
  await trigger.press("Enter");
  await expect(page.getByRole("menuitemradio", { name: "System" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(html).toHaveClass(/\blight\b/);

  await chooseTheme(page, "Light");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(html).toHaveClass(/\blight\b/);
  await chooseTheme(page, "Dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await expect(html).toHaveClass(/\bdark\b/);
  await chooseTheme(page, "System");
  await expect(html).toHaveClass(/\blight\b/);
});

test("theme survives sign-in, the platform tenant selector and sign-out", async ({ page }) => {
  await page.goto("/login");
  await chooseTheme(page, "Dark");
  await submitLogin(page, "root", PASSWORD);
  await expect(page.getByRole("img", { name: "Nexus" })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);

  await page.getByRole("button", { name: "Choose a tenant" }).click();
  await page.getByRole("menuitem", { name: "Demo MSP", exact: true }).click();
  await expect(page.getByRole("button", { name: "Demo MSP", exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Nexus" })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);

  await page.getByRole("button", { name: /Root Admin/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
});

test("a branded tenant keeps readable primary colors and can switch themes on mobile", async ({ browser }) => {
  const page = await signIn(browser, "admin", { width: 390, height: 844 });
  try {
    await page.goto("/settings");
    await page.getByRole("tab", { name: "Tenant", exact: true }).click();
    const settings = page.getByRole("tabpanel", { name: "Tenant" });
    const save = settings.getByRole("button", { name: "Save settings" });
    await settings.getByLabel("Brand colour hex").fill("#163b54");
    await save.click();
    await expect(page.getByText("Tenant settings saved")).toBeVisible();

    for (const preference of ["Dark", "Light"] as const) {
      await chooseTheme(page, preference);
      await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${preference.toLowerCase()}\\b`));
      await expect(save).toHaveCSS("background-color", "rgb(22, 59, 84)");
      await expect(save).toHaveCSS("color", "rgb(255, 255, 255)");
    }
  } finally {
    await page.context().close();
  }
});

test("a pending or failed tenant read keeps platform branding and hides the previous tenant", async ({ page }) => {
  await page.goto("/login");
  await chooseTheme(page, "Dark");
  await submitLogin(page, "root", PASSWORD);
  await expect(page.getByRole("button", { name: "Choose a tenant" })).toBeVisible();
  await page.goto("/tenants");
  await page.getByRole("button", { name: "New tenant" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("Theme Scope MSP");
  await dialog.getByLabel("Slug").fill("theme-scope-msp");
  const created = page.waitForResponse((response) => response.url() === `${API}/tenants` && response.request().method() === "POST");
  await dialog.getByRole("button", { name: "Create tenant" }).click();
  const { id } = await (await created).json() as { id: string };
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Choose a tenant" }).click();
  await page.getByRole("menuitem", { name: "Demo MSP", exact: true }).click();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Tenant", exact: true }).click();
  const settings = page.getByRole("tabpanel", { name: "Tenant" });
  const tenantName = settings.getByLabel("Name", { exact: true });
  await expect(tenantName).toHaveValue("Demo MSP");

  const controlledRead = `${API}/tenants/${id}`;
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  await page.route(controlledRead, async (route) => {
    entered.resolve();
    await release.promise;
    await route.fulfill({
      status: 403,
      headers: { "access-control-allow-origin": new URL(page.url()).origin, "access-control-allow-credentials": "true" },
      json: { message: "Controlled tenant read refusal" },
    });
  });
  try {
    await page.getByRole("button", { name: "Demo MSP", exact: true }).click();
    await page.getByRole("menuitem", { name: "Theme Scope MSP", exact: true }).click();
    await entered.promise;
    await expect(page.getByRole("button", { name: "Theme Scope MSP", exact: true })).toBeVisible();
    await expect(settings.locator('[data-slot="skeleton"]')).toBeVisible();
    await expect(tenantName).toHaveCount(0);
    await expect(page.getByRole("img", { name: "Nexus" })).toBeVisible();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  } finally {
    release.resolve();
  }
  // Phase 04H: the failed read is announced with Retry (UX-07).
  await expect(settings.getByRole("alert")).toContainText("Controlled tenant read refusal");
  await expect(settings.getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(tenantName).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Theme Scope MSP", exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Nexus" })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.unroute(controlledRead);

  await page.getByRole("button", { name: "Theme Scope MSP", exact: true }).click();
  await page.getByRole("menuitem", { name: "Demo MSP", exact: true }).click();
  await expect(tenantName).toHaveValue("Demo MSP");
  await chooseTheme(page, "Light");
  await expect(page.getByRole("img", { name: "Nexus" })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
});
