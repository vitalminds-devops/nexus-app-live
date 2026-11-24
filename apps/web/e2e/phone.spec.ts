import { expect, test, type Locator, type Page } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn } from "./support";

test.describe.configure({ mode: "serial" });
captureFailures();

let phone: Page;

test.beforeAll(async ({ browser }) => {
  await resetAndSeed();
  phone = await signIn(browser, "inventory", { width: 375, height: 800 });
});

test.afterAll(async () => {
  await phone?.context().close();
});

// Route -> a locator that only shows once the route's data has loaded (the heading renders first).
const READY: Record<string, (p: Page) => Locator> = {
  "/warehouse": (p) => p.getByRole("button", { name: "ONU-HG8145" }),
  "/warehouse/setup": (p) => p.locator("tbody td:visible").filter({ hasText: /^ONU-HG8145$/ }).first(),
  "/warehouse/serials": (p) => p.locator("tbody td:visible").filter({ hasText: /^HWTC5A3C10/ }).first(),
  "/warehouse/deliveries": (p) => p.locator("tbody td:visible").filter({ hasText: "MRF-2026-0142" }).first(),
  "/warehouse/deliveries/new": (p) => p.locator("option").filter({ hasText: "Main warehouse" }).first(),
  "/warehouse/transfers/new": (p) => p.locator("option").filter({ hasText: "Crew Alpha" }).first(),
  "/warehouse/movements": (p) => p.locator("tbody td:visible").filter({ hasText: /^HWTC5A3C10|^ONU-HG8145/ }).first(),
  "/warehouse/usage": (p) => p.locator("tbody td:visible").filter({ hasText: "Maria Dela Cruz" }).first(),
  // Seed has no recoveries.
  "/warehouse/recoveries": (p) => p.getByText("No recoveries yet."),
};

test("the tab bar scrolls sideways", async () => {
  await phone.goto("/warehouse");
  const nav = phone.getByRole("navigation", { name: "Warehouse" });
  await expect(nav.getByRole("link").first()).toBeVisible();
  expect(await nav.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
});

test("KPI cards sit 2 by 2 with one-line labels", async () => {
  await phone.goto("/warehouse");
  await expect(phone.getByText("In warehouses")).toBeVisible();
  // The four KPI cards are the siblings in the grid that holds "In warehouses".
  const grid = phone.locator("main .grid").filter({ has: phone.getByText("In warehouses") });
  const kpis = grid.locator('[data-slot="card"]');
  await expect(kpis).toHaveCount(4);
  const boxes = await Promise.all((await kpis.all()).map((k) => k.boundingBox()));
  const xs = new Set(boxes.map((b) => Math.round(b!.x)));
  const ys = new Set(boxes.map((b) => Math.round(b!.y)));
  expect(xs.size).toBe(2);
  expect(ys.size).toBe(2);
  for (const k of await kpis.all()) {
    const label = k.locator("span.text-sm").first();
    const lineHeight = await label.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
    expect((await label.boundingBox())!.height).toBeLessThanOrEqual(lineHeight + 1);
  }
});

for (const [route, ready] of Object.entries(READY)) {
  test(`no sideways page scroll on ${route}`, async () => {
    await phone.goto(route);
    await expect(phone.locator("main h1:visible").first()).toBeVisible();
    const target = ready(phone);
    await (route.endsWith("/new") ? expect(target).toBeAttached() : expect(target).toBeVisible());
    expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("a material panel is full width with its own Close button", async () => {
  await phone.goto("/warehouse");
  await phone.getByRole("button", { name: "ONU-HG8145" }).click();
  const panel = phone.getByRole("dialog", { name: "Material stock" });
  await expect(panel.getByRole("button", { name: "Close" })).toBeVisible();
  expect((await panel.boundingBox())!.width).toBeCloseTo(375, 0);
});
