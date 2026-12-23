import { contrastWithWhite } from "@nexus/shared";
import { expect, test } from "@playwright/test";
import { captureFailures, resetAndSeed, signIn } from "./support";

captureFailures();
test.beforeAll(resetAndSeed);

test("the serials table is named, reachable by Tab and scrolls by keyboard when it overflows", async ({ browser }) => {
  const page = await signIn(browser, "admin", { width: 390, height: 844 });
  try {
    await page.goto("/warehouse/serials");
    await expect(page.getByRole("cell", { name: "HWTC5A3C101D", exact: true })).toBeAttached();

    const serials = page.getByRole("region", { name: "Serials table" });
    const locations = page.getByLabel("Location", { exact: true });
    await locations.press("Tab");
    await expect(serials).toBeFocused();
    await expect(serials.getByRole("table")).toBeVisible();
    expect(await serials.evaluate((region) => region.scrollWidth)).toBeGreaterThan(
      await serials.evaluate((region) => region.clientWidth),
    );
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => serials.evaluate((region) => region.scrollLeft)).toBeGreaterThan(0);

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(serials).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: "Serial no." })).toBeVisible();
    const pagination = page.getByRole("navigation", { name: "Pagination" });
    const next = pagination.getByRole("button", { name: "Next" });
    // Staff have a row actions button on every row, so the first one follows the filters; the pager is reached from there.
    await locations.press("Tab");
    await expect(page.getByRole("button", { name: /^Actions for / }).first()).toBeFocused();
    await next.focus();
    await next.press("Enter");
    await expect(pagination.getByText("Page 2")).toBeVisible();
    await expect(page.getByRole("cell", { name: "HWTC5A3C1000", exact: true })).toBeAttached();
  } finally {
    await page.context().close();
  }
});

test("overflowing read-only tables expose named keyboard scroll targets across modules", async ({ browser }) => {
  const page = await signIn(browser, "admin", { width: 320, height: 800 });
  try {
    const pages = [
      { route: "/warehouse/recoveries", name: "Warehouse recoveries table", column: "Recorded by" },
      { route: "/business-center/outbound", name: "Outbound call history table", column: "Outcome" },
      { route: "/collections/ibas", name: "IBAS rows table", column: "Account" },
      { route: "/dashboard", name: "Activation targets vs actual table", column: "Variance" },
    ];

    for (const { route, name, column } of pages) {
      await page.goto(route);
      const region = page.getByRole("region", { name, exact: true });
      await expect(region.getByRole("columnheader", { name: column, exact: true })).toBeAttached();
      await expect(region).toHaveAttribute("tabindex", "0");
      await region.focus();
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    }
  } finally {
    await page.context().close();
  }
});

test("desktop sidebar controls and branding share a named landmark", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    const sidebar = page.getByRole("complementary", { name: "Nexus sidebar" });
    await expect(sidebar.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
    await expect(sidebar.getByRole("img", { name: "Nexus" })).toBeVisible();
    await expect(sidebar.getByRole("button", { name: "Collapse or expand the sidebar" })).toBeVisible();
    await expect(sidebar.getByRole("button", { name: "Change theme" })).toBeVisible();
    await expect(page.getByRole("main")).toHaveCount(1);
  } finally {
    await page.context().close();
  }
});


test("tenant primary buttons keep AA contrast on hover in both themes", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    await page.goto("/settings");
    await page.getByRole("tab", { name: "Tenant", exact: true }).click();
    const panel = page.getByRole("tabpanel", { name: "Tenant" });
    const save = panel.getByRole("button", { name: "Save settings" });
    await panel.getByLabel("Brand colour hex").fill("#767676");
    await save.click();
    await expect(page.getByText("Tenant settings saved")).toBeVisible();

    for (const theme of ["Light", "Dark"] as const) {
      await page.getByRole("button", { name: "Change theme" }).click();
      await page.getByRole("menuitemradio", { name: theme, exact: true }).click();
      await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme.toLowerCase()}\\b`));
      await save.hover();
      await save.evaluate((target) => Promise.all(target.getAnimations().map((animation) => animation.finished)));
      await expect(save).toHaveCSS("color", "rgb(255, 255, 255)");
      await expect.poll(async () => {
        const background = await save.evaluate((target) => {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 1;
          const ctx = canvas.getContext("2d")!;
          const surfaces: string[] = [];
          for (let element: Element | null = target; element; element = element.parentElement) {
            surfaces.unshift(getComputedStyle(element).backgroundColor);
          }
          for (const surface of surfaces) {
            ctx.fillStyle = surface;
            ctx.fillRect(0, 0, 1, 1);
          }
          return "#" + Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3), (channel) =>
            channel.toString(16).padStart(2, "0"),
          ).join("");
        });
        return contrastWithWhite(background);
      }).toBeGreaterThanOrEqual(4.5);
    }
  } finally {
    await page.context().close();
  }
});

test("the phone navigation drawer opens without sliding when reduced motion is requested", async ({ browser }) => {
  const page = await signIn(browser, "admin", { width: 390, height: 844 });
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const open = page.getByRole("button", { name: "Open menu" });
    await open.press("Enter");
    const drawer = page.getByRole("dialog", { name: "Navigation" });
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveCSS("animation-name", "none");
    await expect(drawer).toHaveCSS("transition-property", "none");
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(open).toBeFocused();
  } finally {
    await page.context().close();
  }
});

// F07-02: a modal menu set aria-hidden on the page around it, so axe reported aria-hidden-focus and a missing main landmark.
test("an open menu leaves the page exposed and keeps keyboard focus in the menu", async ({ browser }) => {
  const page = await signIn(browser, "admin");
  try {
    for (const [path, trigger] of [
      ["/dashboard", page.getByRole("button", { name: /Administrator$/ })],
      ["/settings", page.getByRole("button", { name: /^Actions for / }).first()],
    ] as const) {
      await page.goto(path);
      await trigger.click();
      await expect(page.getByRole("menu")).toBeVisible();
      // getByRole skips aria-hidden content: the landmark must stay in the accessibility tree.
      await expect(page.getByRole("main")).toHaveCount(1);
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Tab");
      await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="menu"]'))).toBe(true);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toBeHidden();
      await expect(trigger).toBeFocused();
    }
  } finally {
    await page.context().close();
  }

  // The phone account menu sits in the navigation drawer, itself a modal dialog.
  const phone = await signIn(browser, "admin", { width: 390, height: 844 });
  try {
    await phone.getByRole("button", { name: "Open menu" }).click();
    const account = phone.getByRole("button", { name: /Administrator$/ });
    await account.click();
    await expect(phone.getByRole("menu")).toBeVisible();
    await phone.keyboard.press("ArrowDown");
    await expect.poll(() => phone.evaluate(() => !!document.activeElement?.closest('[role="menu"]'))).toBe(true);
    await phone.keyboard.press("Escape");
    await expect(account).toBeFocused();
    await phone.getByRole("menuitem", { name: "Change password" }).count().then((n) => expect(n).toBe(0));
  } finally {
    await phone.context().close();
  }
});
