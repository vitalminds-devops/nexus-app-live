import { expect, test, type Page } from "@playwright/test";
import { API, PASSWORD, resetAndSeed, signIn, submitLogin } from "./support";

test.beforeAll(resetAndSeed);

async function expectStartPage(page: Page) {
  await page.getByRole("link", { name: "Go to your start page" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
}

test("a tenant admin can return from a denied platform screen", async ({ browser }) => {
  const admin = await signIn(browser, "admin");
  try {
    await admin.goto("/tenants");
    await expect(admin.getByRole("heading", { name: "Access denied" })).toBeVisible();
    await expect(admin.getByRole("button", { name: "New tenant" })).toHaveCount(0);
    await expect(admin.getByRole("table")).toHaveCount(0);
    await expectStartPage(admin);
  } finally {
    await admin.context().close();
  }
});

test("an unknown child of a known module shows the missing page", async ({ browser }) => {
  const admin = await signIn(browser, "admin", { width: 375, height: 812 });
  try {
    await admin.goto("/customers/missing-page");
    await expect(admin.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expectStartPage(admin);
  } finally {
    await admin.context().close();
  }
});

test("a sales agent can recover from denied Business Center and Warehouse screens", async ({ browser }) => {
  const sales = await signIn(browser, "sales");
  try {
    for (const path of ["/business-center/surveys", "/warehouse"]) {
      await sales.goto(path);
      await expect(sales.getByRole("heading", { name: "Access denied" })).toBeVisible();
      await expect(sales.getByRole("main").getByRole("table")).toHaveCount(0);
      await sales.getByRole("link", { name: "Go to your start page" }).click();
      await expect(sales).toHaveURL(/\/sales$/);
    }
    for (const path of ["/business-center/surveys/missing-page", "/warehouse/recoveries/missing-page"]) {
      await sales.goto(path);
      await expect(sales.getByRole("heading", { name: "Page not found" })).toBeVisible();
      await sales.getByRole("link", { name: "Go to your start page" }).click();
      await expect(sales).toHaveURL(/\/sales$/);
    }
  } finally {
    await sales.context().close();
  }
});

test("a page render error offers a working return to the start page", async ({ browser }) => {
  const admin = await signIn(browser, "admin");
  let intercepted = false;
  try {
    await admin.route(
      (url) => url.origin === API && url.pathname === "/customers" && url.searchParams.has("limit"),
      (route) => {
        if (route.request().method() !== "GET" || intercepted) return route.continue();
        intercepted = true;
        return route.fulfill({ json: {} });
      },
    );
    await admin.goto("/customers");
    await expect(admin.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
    expect(intercepted).toBe(true);
    await expectStartPage(admin);
  } finally {
    await admin.context().close();
  }
});

test("staff with no accessible modules can return to sign in", async ({ browser, page }) => {
  const admin = await signIn(browser, "admin");
  try {
    await admin.goto("/settings");
    await admin.getByRole("tab", { name: "Role access" }).click();
    await admin.getByRole("button", { name: /^Technician/ }).click();
    // Technicians' pages: their portal and VeriFi.
    for (const label of [/^Technician portal/i, /^VeriFi photo verification/i]) {
      const access = admin.getByRole("switch", { name: label });
      await access.click();
      await expect(access).not.toBeChecked();
    }

    await page.goto("/login");
    await submitLogin(page, "tech", PASSWORD);
    await expect(page.getByRole("heading", { name: "No pages available" })).toBeVisible();
    for (const [path, heading] of [
      ["/business-center", "Access denied"],
      ["/warehouse/missing-page", "Page not found"],
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      await page.getByRole("link", { name: "Go to your start page" }).click();
      await expect(page).toHaveURL(/\/no-access$/);
      await expect(page.getByRole("heading", { name: "No pages available" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Go to your start page" })).toHaveCount(0);
    }
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
  } finally {
    for (const label of [/^Technician portal/i, /^VeriFi photo verification/i]) {
      const access = admin.getByRole("switch", { name: label });
      if (await access.count() && (await access.getAttribute("aria-checked")) === "false") {
        await access.click();
        await expect(access).toBeChecked();
      }
    }
    await admin.context().close();
  }
});
