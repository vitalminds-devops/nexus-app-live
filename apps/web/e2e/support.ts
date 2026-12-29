import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";

export const WEB = `http://localhost:${process.env.E2E_WEB_PORT ?? 3101}`;
export const API = `http://localhost:${process.env.E2E_API_PORT ?? 3100}`;
export const PASSWORD = "Correct-horse-9";
export const REPO = path.resolve(__dirname, "../../..");
const API_DIR = path.join(REPO, "apps/api");

/** The browser tests truncate their database: refuse anything but nexus_test. */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url?.includes("nexus_test")) throw new Error(`Refusing to run browser tests against ${url ?? "(no TEST_DATABASE_URL)"}: expected the nexus_test database`);
  return url;
}

interface PgClient {
  connect(): Promise<void>;
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  end(): Promise<void>;
}

function pgClient(): PgClient {
  // pg lives in the API's dependencies, resolved the way the seed script does.
  const apiRequire = createRequire(path.join(API_DIR, "package.json"));
  const pg = createRequire(apiRequire.resolve("@prisma/adapter-pg"))("pg") as { Client: new (o: { connectionString: string }) => PgClient };
  return new pg.Client({ connectionString: testDatabaseUrl() });
}

/** One SQL statement against the test database, for state a browser test can't create through the UI (e.g. an AI verdict). */
export async function sql<T>(text: string, params: unknown[] = []): Promise<T[]> {
  const db = pgClient();
  await db.connect();
  try {
    return (await db.query<T>(text, params)).rows;
  } finally {
    await db.end();
  }
}

/** Empties the test database (same tables as apps/api/test/helpers.ts resetDb) and loads the warehouse demo seed. */
export function resetAndSeed(): Promise<void> {
  return seed(false);
}

export function resetAndSeedDispatch(): Promise<void> {
  return seed(true);
}

async function seed(dispatch: boolean): Promise<void> {
  const url = testDatabaseUrl();
  // pg lives in the API's dependencies, resolved the way the seed script does.
  const apiRequire = createRequire(path.join(API_DIR, "package.json"));
  const pg = createRequire(apiRequire.resolve("@prisma/adapter-pg"))("pg") as { Client: new (o: { connectionString: string }) => PgClient };
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    const { rows } = await db.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'psgc_locations')`,
    );
    if (rows.length) await db.query(`TRUNCATE ${rows.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  } finally {
    await db.end();
  }
  // Throws on a non-zero exit; the seed's output goes to the test log.
  execFileSync(process.execPath, [path.join(API_DIR, "scripts/seed-warehouse-demo.mjs")], {
    cwd: REPO,
    env: { ...process.env, API_URL: API, TEST_DATABASE_URL: url, SEED_DISPATCH_FIXTURE: dispatch ? "1" : "0" },
    stdio: "inherit",
  });
}

export type Username = "inventory" | "viewer" | "dispatch" | "admin" | "root" | "sales" | "sales-support" | "tech" | "tech-member" | "tech-next" | "tech-next-member" | "tech-driver" | "care";

function fillPassword(field: Locator, password: string) {
  // These form fields are uncontrolled. Avoid Playwright's fill action log for temporary credentials.
  return field.evaluate((input: HTMLInputElement, value) => { input.value = value; }, password);
}

export async function submitLogin(page: Page, username: string, password: string) {
  await page.getByLabel("Email or username").fill(username);
  await fillPassword(page.getByLabel("Password", { exact: true }), password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function submitPasswordChange(page: Page, current: string, next: string) {
  await fillPassword(page.getByLabel("Current password", { exact: true }), current);
  await fillPassword(page.getByLabel("New password", { exact: true }), next);
  await fillPassword(page.getByLabel("Confirm new password", { exact: true }), next);
  await page.getByRole("button", { name: "Save password" }).click();
}

const contexts = new Set<BrowserContext>();

/** Call at the top of each spec file: on failure, attaches a screenshot of every open page. Playwright already traces contexts made from the `browser` fixture, but only screenshots its own `page`. */
export function captureFailures() {
  test.afterEach(async ({}, testInfo) => {
    if (testInfo.status === testInfo.expectedStatus) return;
    let n = 0;
    for (const context of contexts) {
      for (const page of context.pages()) {
        if (page.isClosed()) continue;
        // A crashed page must not mask the real failure.
        try {
          await testInfo.attach(`screenshot-${n++}`, { body: await page.screenshot({ timeout: 5000 }), contentType: "image/png" });
        } catch {}
      }
    }
  });
}

/** A fresh context signed in through the login page; keep it for the whole file (refresh tokens rotate). */
export async function signIn(browser: Browser, username: Username, viewport = { width: 1440, height: 900 }): Promise<Page> {
  const context = await browser.newContext({ baseURL: WEB, viewport });
  contexts.add(context);
  context.on("close", () => contexts.delete(context));
  const page = await context.newPage();
  await page.goto("/login");
  await submitLogin(page, username, PASSWORD);
  // Below 1024 CSS px the sidebar is a drawer opened from the compact header.
  await page.getByRole("button", { name: viewport.width < 1024 ? "Open menu" : "Collapse or expand the sidebar" }).waitFor();
  return page;
}

export function warehouseTab(page: Page, name: string) {
  return page.getByRole("navigation", { name: "Warehouse" }).getByRole("link", { name, exact: true });
}

/** Chooses a `YYYY-MM-DD` day in a DatePicker (its button name starts with `label`, or pass the trigger): opens its popover, pages to the month and clicks the day. */
export async function pickDay(page: Page, label: string | Locator, day: string) {
  await (typeof label === "string" ? page.getByRole("button", { name: new RegExp(`^${label}`) }) : label).click();
  const target = page.locator(`[data-day="${day}"] button`);
  // The 11th cell is in the second week, so it is always inside the month on show.
  const shown = page.locator('[data-slot="popover-content"] [data-day]').nth(10);
  for (let i = 0; i < 24 && !(await target.isVisible()); i++) {
    const earlier = day < ((await shown.getAttribute("data-day")) ?? day);
    await page.getByRole("button", { name: earlier ? /previous month/i : /next month/i }).click();
  }
  await target.click();
  // A closing popover keeps its cells for a moment; the next picker must not find them.
  await expect(page.locator('[data-slot="popover-content"]')).toHaveCount(0);
}

/** Chooses a `YYYY-MM-DDTHH:mm` value in a DateTimePicker (pass its day button, or the label its name starts with). */
export async function pickDateTime(page: Page, label: string | Locator, value: string) {
  const [day, time] = value.split("T");
  const trigger = typeof label === "string" ? page.getByRole("button", { name: new RegExp(`^${label}`) }) : label;
  await pickDay(page, trigger, day);
  const [hour, minute] = time.split(":").map(Number);
  const pick = async (name: string, option: string) => {
    await trigger.locator("xpath=..").getByRole("combobox", { name }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  await pick("Hour", String(hour % 12 || 12));
  await pick("Minute", String(minute).padStart(2, "0"));
  await pick("AM or PM", hour >= 12 ? "PM" : "AM");
}

/** Empties an optional day in a DatePicker or DateTimePicker with its Clear action. */
export async function clearDay(trigger: Locator) {
  await trigger.click();
  await trigger.page().getByRole("button", { name: "Clear", exact: true }).click();
}

/** Moves a dispatch card one place by keyboard, as a screen-reader user would: Space picks up, an arrow key moves, Space drops. */
export async function moveCard(page: Page, joNumber: string, to: "earlier" | "later") {
  // Two columns from 1280 px wide: neighbours are then side by side, otherwise one above the other.
  const wide = (page.viewportSize()?.width ?? 0) >= 1280;
  const key = wide ? (to === "earlier" ? "ArrowLeft" : "ArrowRight") : to === "earlier" ? "ArrowUp" : "ArrowDown";
  // dnd-kit announces every step in its live region: wait for each one instead of sleeping.
  const announcement = page.locator('[role="status"][id^="DndLiveRegion"]');
  await page.getByRole("button", { name: `Reorder ${joNumber}` }).focus();
  await page.keyboard.press("Space");
  // The region keeps only the latest message: "Picked up …" is replaced at once by "… is over place N".
  await expect(announcement).toContainText(/Picked up|is over/);
  const before = (await announcement.textContent()) ?? "";
  await page.keyboard.press(key);
  await expect(announcement).not.toHaveText(before);
  await page.keyboard.press("Space");
  await expect(announcement).toContainText("dropped");
}

export async function apiCall<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  const res = await fetch(API + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return (await res.json()) as T;
}
export const tokenFor = async (login: string) => (await apiCall<{ accessToken: string }>("POST", "/auth/login", undefined, { login, password: PASSWORD })).accessToken;

/** Submits a form three times before React can re-render. */
export const triple = (form: Locator) => form.evaluate((f: HTMLFormElement) => { f.requestSubmit(); f.requestSubmit(); f.requestSubmit(); });
export function counter(page: Page, method: string, path: RegExp) {
  const seen: string[] = [];
  page.on("request", (r) => r.method() === method && r.url().startsWith(API) && path.test(new URL(r.url()).pathname) && seen.push(r.url()));
  return seen;
}
