import { expect, test } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn } from "./support";

captureFailures();

test("shared blocks: row actions, KPI strip, glyph, header", async ({ browser }) => {
  await resetAndSeed();
  const page = await signIn(browser, "admin");
  await page.goto("/fixtures/shared-blocks");
  const log = page.getByTestId("log");

  // Row A: pill and menu; the pill does not open the row; destructive item is last.
  const rowA = page.getByRole("row", { name: /Row A/ });
  await rowA.getByRole("button", { name: "Do it" }).focus();
  await page.keyboard.press("Enter");
  await expect(log).toHaveText("primary a");
  await rowA.getByRole("button", { name: "Actions for Row A" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Rename", "Archive"]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(log).toHaveText("primary a");

  // No menu items: no "⋯". A disabled primary is aria-disabled and ignores clicks.
  await expect(page.getByRole("button", { name: /Actions for Row B/ })).toHaveCount(0);
  const invalid = page.getByRole("row", { name: /Row C/ }).getByRole("button", { name: "Do it" });
  await expect(invalid).toHaveAttribute("aria-disabled", "true");
  await invalid.click({ force: true });
  await invalid.focus();
  await page.keyboard.press("Enter");
  await expect(log).toHaveText("primary a");

  // A menu without a primary still shows "⋯"; the primary pill's name carries the row.
  await expect(page.getByRole("button", { name: "Actions for Row D (menu only)" })).toBeVisible();
  await expect(page.getByRole("row", { name: /Row D/ }).getByRole("button", { name: /^Do it/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Do it Row A", exact: true })).toBeVisible();

  // KPI strip: one card, four cells split by hairlines (gap-px over the border colour).
  const strip = page.locator("[data-kpi-strip]");
  await expect(strip.locator("> div")).toHaveCount(4);
  await expect(strip).toHaveClass(/gap-px/);
  await expect(strip).toContainText("Cell 3");

  // Glyph shape and text together; header crumbs.
  await expect(page.getByText("Needs attention")).toBeVisible();
  await expect(page.getByText("Done")).toBeVisible();
  const crumbs = page.getByRole("navigation", { name: "breadcrumb" });
  await expect(crumbs.getByRole("link", { name: "Things" })).toHaveAttribute("href", "/fixtures/shared-blocks?x=1");
  await expect(crumbs.getByText("Thing 1")).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("searchbox", { name: "Search things" })).toBeVisible();
});

test("shared blocks: job orders KPI strip and facet check list", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  await page.goto("/job-orders");
  await expect(page.locator("[data-kpi-strip] > div")).toHaveCount(4);
  await page.getByRole("button", { name: "Status", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "For dispatch" }).click();
  await expect(page).toHaveURL(/status=FOR_DISPATCH/);
  await page.getByRole("button", { name: "Status: For dispatch" }).click();
  await expect(page.getByRole("menuitemcheckbox", { name: "For dispatch" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("menuitem", { name: "Clear filter" }).click();
  await expect(page).not.toHaveURL(/status=/);
  await page.goto("/job-orders");
  await expect(page.getByText("To verify")).toBeVisible();
  await page.screenshot({ path: "test-results/jo-light.png" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: "test-results/jo-dark.png" });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/fixtures/shared-blocks");
  await page.getByRole("button", { name: "Actions for Row A" }).click();
  await page.screenshot({ path: "test-results/fx-light.png" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: "test-results/fx-dark.png" });
});
