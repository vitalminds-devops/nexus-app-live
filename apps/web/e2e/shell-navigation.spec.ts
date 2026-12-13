import { expect, test } from "@playwright/test";
import { API, PASSWORD, resetAndSeed, signIn, submitLogin } from "./support";

test.beforeAll(resetAndSeed);

for (const width of [320, 360, 390, 768, 1023]) {
  test(`navigation at ${width}px has keyboard dismissal and returns focus`, async ({ page }) => {
    await page.setViewportSize({ width, height: 768 });
    await page.goto("/login");
    await submitLogin(page, "admin", PASSWORD);
    await expect(page).toHaveURL(/\/dashboard$/);

    const opener = page.getByRole("button", { name: "Open menu" });
    const drawer = page.getByRole("dialog", { name: "Navigation" });
    await opener.press("Enter");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
    const close = drawer.getByRole("button", { name: "Close navigation" });
    await expect(close).toBeVisible();

    await close.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(drawer.getByRole("button", { name: /Ana Lopez/ })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(opener).toBeFocused();

    await opener.press("Space");
    await close.click();
    await expect(drawer).toBeHidden();
    await expect(opener).toBeFocused();

    // Escape from a nav link: no hidden tooltip may swallow it.
    await opener.press("Enter");
    await drawer.getByRole("link", { name: "Reports" }).focus();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(opener).toBeFocused();

    await opener.press("Enter");
    await drawer.getByRole("link", { name: "Customers" }).press("Enter");
    await expect(page).toHaveURL(/\/customers$/);
    await expect(drawer).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

for (const width of [1024, 1025]) {
  test(`navigation at ${width}px has a named desktop rail`, async ({ browser }) => {
    const page = await signIn(browser, "admin", { width, height: 768 });
    try {
      const nav = page.getByRole("navigation", { name: "Main navigation" });
      const toggle = page.getByRole("button", { name: "Collapse or expand the sidebar" });
      await expect(page.getByRole("button", { name: "Open menu" })).toHaveCount(0);
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await toggle.press("Enter");
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      const reports = nav.getByRole("link", { name: "Reports", exact: true });
      await reports.focus();
      await expect(reports).toBeFocused();
      await reports.press("Enter");
      await expect(page).toHaveURL(/\/reports$/);
      await expect(reports).toHaveAttribute("aria-current", "page");
      await page.setViewportSize({ width, height: 480 });
      await reports.hover();
      await page.mouse.wheel(0, 700);
      const settings = nav.getByRole("link", { name: "Settings", exact: true });
      await expect(settings).toBeInViewport();
      // A real pointer click on the rail item just above a group label: a hidden label overlapping it must not intercept the click.
      await nav.getByRole("link", { name: "Collections", exact: true }).click();
      await expect(page).toHaveURL(/\/collections$/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    } finally {
      await page.context().close();
    }
  });
}

for (const [role, denied, landing] of [
  ["viewer", "/settings", "/dashboard"],
  ["sales", "/dispatch?tab=crews", "/sales"],
] as const) {
  test(`${role} can recover from a denied direct route`, async ({ browser }) => {
    const page = await signIn(browser, role);
    try {
      const beforeDenied = page.getByRole("main").getByRole("heading", { level: 1 });
      await expect(beforeDenied).toBeVisible();
      const deniedReads: string[] = [];
      page.on("request", request => {
        const url = new URL(request.url());
        if (url.origin === API && ["/dispatches", "/crews"].includes(url.pathname)) {
          deniedReads.push(url.pathname);
        }
      });

      await page.goto(denied);
      const main = page.getByRole("main");
      await expect(main.getByRole("heading", { name: "Access denied" })).toBeVisible();
      await expect(main.getByRole("tablist")).toHaveCount(0);
      expect(deniedReads).toEqual([]);
      await main.getByRole("link", { name: "Go to your start page" }).click();
      await expect(page).toHaveURL(url => url.pathname === landing);
    } finally {
      await page.context().close();
    }
  });
}

test("tablet navigation closes on resize without trapping the desktop shell", async ({ browser }) => {
  const page = await signIn(browser, "admin", { width: 1023, height: 768 });
  try {
    await page.getByRole("button", { name: "Open menu" }).press("Enter");
    const drawer = page.getByRole("dialog", { name: "Navigation" });
    await expect(drawer).toBeVisible();
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(drawer).toBeHidden();
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Collapse or expand the sidebar" })).toBeFocused();
    await page.setViewportSize({ width: 1023, height: 768 });
    await expect(drawer).toBeHidden();
    await expect(page.getByRole("button", { name: "Open menu" })).toBeFocused();
  } finally {
    await page.context().close();
  }
});

test("a platform administrator can change tenant scope and open account settings from the drawer", async ({ browser }) => {
  const page = await signIn(browser, "root", { width: 390, height: 844 });
  try {
    const header = page.getByRole("main").locator("header").first();
    const opener = page.getByRole("button", { name: "Open menu" });
    const drawer = page.getByRole("dialog", { name: "Navigation" });
    const tenant = "Synthetic Connectivity Services for Long Tenant Names";
    await expect(header.getByRole("status")).toHaveText("Platform scope");
    await opener.press("Enter");
    await drawer.getByRole("link", { name: "Tenants", exact: true }).press("Enter");
    await expect(page).toHaveURL(/\/tenants$/);
    await page.getByRole("button", { name: "New tenant" }).click();
    const newTenant = page.getByRole("dialog");
    await newTenant.getByLabel("Name", { exact: true }).fill(tenant);
    await newTenant.getByLabel("Slug").fill("synthetic-connectivity");
    await newTenant.getByRole("button", { name: "Create tenant" }).click();
    await expect(newTenant).toBeHidden();

    await opener.press("Enter");
    await expect(drawer.getByRole("button", { name: "Choose a tenant" })).toHaveAccessibleDescription("Selected tenant");
    await drawer.getByRole("button", { name: "Choose a tenant" }).press("Enter");
    await page.getByRole("menuitem", { name: tenant, exact: true }).click();
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(drawer.getByRole("button", { name: tenant, exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(header.getByRole("status")).toHaveText(`Selected tenant: ${tenant}`);
    await expect(header.getByRole("img", { name: "Nexus" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

    await opener.press("Enter");
    await drawer.getByRole("button", { name: /Root Admin/ }).press("Enter");
    await page.keyboard.press("Escape");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("button", { name: /Root Admin/ })).toBeFocused();
    await drawer.getByRole("button", { name: /Root Admin/ }).press("Enter");
    await page.getByRole("menuitem", { name: "Change password" }).press("Enter");
    await expect(page).toHaveURL(/\/change-password$/);
    await expect(page.getByLabel("Current password", { exact: true })).toBeVisible();
  } finally {
    await page.context().close();
  }
});

