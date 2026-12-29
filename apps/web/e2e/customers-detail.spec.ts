import { expect, test } from "@playwright/test";
import { apiCall, captureFailures, resetAndSeed, signIn, tokenFor } from "./support";

captureFailures();
test.use({ actionTimeout: 10_000 });
test.beforeEach(() => resetAndSeed());
test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const search = (page: import("@playwright/test").Page) => page.getByRole("searchbox", { name: "Search customers" });

for (const scheme of ["light", "dark"] as const) {
  test(`Customers list: KPI strip, one-line rows, row click opens the page (${scheme})`, async ({ browser }) => {
    const page = await signIn(browser, "admin");
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/customers");
    await expect(page.locator("[data-kpi-strip]")).toBeVisible();
    await search(page).fill("Jose");
    const row = page.getByRole("row", { name: /Jose Rizal/ });
    await expect(row).toBeVisible();
    // One line per row.
    expect((await row.boundingBox())!.height).toBeLessThan(64);
    await page.screenshot({ path: test.info().outputPath(`customers-list-${scheme}.png`), animations: "disabled" });
    // No side panel: the row opens the page.
    await row.getByText("Jose Rizal").click();
    await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}/);
    await expect(page.getByRole("heading", { name: "Jose Rizal", level: 1 })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "breadcrumb" })).toContainText("Customers");
    await expect(page.getByText("Customer since", { exact: true })).toBeVisible();
    await expect(page.getByRole("tab")).toHaveText(["Overview", "Job orders", "KYC"]);
    await page.screenshot({ path: test.info().outputPath(`customers-detail-${scheme}.png`), animations: "disabled" });
  });
}

test("the main column is a link: Enter opens the page, the pill and menu do not", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  await page.goto("/customers");
  await search(page).fill("Jose");
  const row = page.getByRole("row", { name: /Jose Rizal/ });
  await row.getByRole("link", { name: /Open Jose Rizal/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}/);
  await page.getByRole("navigation", { name: "breadcrumb" }).getByRole("link", { name: "Customers" }).click();
  await expect(page).toHaveURL(/\/customers(\?.*)?$/);

  await search(page).fill("Jose");
  await page.getByRole("row", { name: /Jose Rizal/ }).getByRole("button", { name: "Actions for Jose Rizal" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Edit customer"]);
  await expect(page).toHaveURL(/\/customers(\?.*)?$/);
  await page.getByRole("menuitem", { name: "Edit customer" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page).toHaveURL(/\/customers(\?.*)?$/);
});

test("the Status facet filters and the back crumb keeps it", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  await page.goto("/customers");
  await page.getByRole("button", { name: "Status" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Terminated" }).click();
  await expect(page.getByText("No customer matches these filters.")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Status: Terminated/ }).click();
  await page.getByRole("menuitem", { name: "Clear filter" }).click();
  const rows = page.locator("tbody tr");
  await expect(rows.first()).toBeVisible();
  const status = (await rows.first().getByText(/Prospect|Active|ADS|PDS|Terminated/).first().innerText()).trim();
  await page.getByRole("button", { name: "Status" }).click();
  await page.getByRole("menuitemcheckbox", { name: status, exact: true }).click();
  await page.keyboard.press("Escape");
  await rows.first().getByRole("link").first().click();
  await page.getByRole("navigation", { name: "breadcrumb" }).getByRole("link", { name: "Customers" }).click();
  await expect(page.getByRole("button", { name: `Status: ${status}` })).toBeVisible();
});

test("New job order from the row and from the page opens the new job order page with the customer locked", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  await page.goto("/customers");
  await search(page).fill("Lena");
  await page.getByRole("button", { name: "New job order Lena Bautista" }).click();
  await expect(page).toHaveURL(/\/job-orders\/new\?customerId=[0-9a-f-]{36}$/);
  await expect(page.locator("#jo-customer")).toContainText("Lena Bautista");
  await expect(page.getByRole("button", { name: "Change", exact: true })).toHaveCount(0);

  await page.goBack();
  await page.getByRole("row", { name: /Lena Bautista/ }).getByText("Lena Bautista").click();
  await page.getByRole("link", { name: "New job order" }).click();
  await expect(page).toHaveURL(/\/job-orders\/new\?customerId=/);
});

test("Job orders tab rows link to the job order with the customer as the breadcrumb", async ({ browser }) => {
  const admin = await tokenFor("admin");
  const [lena] = await apiCall<{ id: string }[]>("GET", "/customers?q=Lena", admin);
  const jo = await apiCall<{ id: string; joNumber: string }>("POST", "/job-orders", admin, { type: "VISIT", customerId: lena.id });
  const page = await signIn(browser, "admin");
  await page.goto(`/customers/${lena.id}`);
  await page.getByRole("tab", { name: "Job orders" }).click();
  const link = page.getByRole("link", { name: new RegExp(jo.joNumber) });
  await expect(link).toHaveAttribute("href", `/job-orders/${jo.id}?from=customer:${lena.id}`);
  await link.click();
  await expect(page.getByRole("navigation", { name: "breadcrumb" })).toContainText(`Customers`);
  await expect(page.getByRole("navigation", { name: "breadcrumb" })).toContainText("Lena Bautista");
  await expect(page.getByRole("navigation", { name: "breadcrumb" })).toContainText(jo.joNumber);
});

test("an unknown customer id is not found, and the KYC tab shows the files", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  await page.goto("/customers/00000000-0000-4000-8000-000000000000");
  await expect(page.getByText("Customer not found")).toBeVisible();
  await page.goto("/customers/not-an-id");
  await expect(page.getByText("Customer not found")).toBeVisible();

  const [lena] = await apiCall<{ id: string }[]>("GET", "/customers?q=Lena", await tokenFor("admin"));
  await page.goto(`/customers/${lena.id}`);
  await page.getByRole("tab", { name: "KYC" }).click();
  await expect(page.getByRole("tabpanel", { name: "KYC" })).toContainText("Proof of billing");
});

test("a viewer sees no row actions and no New job order", async ({ browser }) => {
  const page = await signIn(browser, "viewer");
  await page.goto("/customers");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Actions for / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^New job order / })).toHaveCount(0);
});
