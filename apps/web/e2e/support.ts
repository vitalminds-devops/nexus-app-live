import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test, type Browser, type BrowserContext, type Page } from "@playwright/test";

export const WEB = "http://localhost:3101";
export const API = "http://localhost:3100";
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
  query<T>(sql: string): Promise<{ rows: T[] }>;
  end(): Promise<void>;
}

/** Empties the test database (same tables as apps/api/test/helpers.ts resetDb) and loads the warehouse demo seed. */
export async function resetAndSeed(): Promise<void> {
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
  // Uploaded files from earlier runs. The running API's local disk (@nestjs/storage) makes its internal
  // tmp and meta directories only at startup and writes through them, so put them back.
  const uploads = path.join(API_DIR, ".e2e-uploads");
  rmSync(uploads, { recursive: true, force: true });
  for (const dir of ["tmp", "meta"]) mkdirSync(path.join(uploads, ".nest-storage", dir), { recursive: true });
  // Throws on a non-zero exit; the seed's output goes to the test log.
  execFileSync(process.execPath, [path.join(API_DIR, "scripts/seed-warehouse-demo.mjs")], {
    cwd: REPO,
    env: { ...process.env, API_URL: API, TEST_DATABASE_URL: url },
    stdio: "inherit",
  });
}

export type Username = "inventory" | "viewer" | "dispatch" | "admin" | "root" | "sales";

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
export async function signIn(browser: Browser, username: Username): Promise<Page> {
  const context = await browser.newContext({ baseURL: WEB, viewport: { width: 1440, height: 900 } });
  contexts.add(context);
  context.on("close", () => contexts.delete(context));
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email or username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Collapse or expand the sidebar" }).waitFor();
  return page;
}

export function warehouseTab(page: Page, name: string) {
  return page.getByRole("navigation", { name: "Warehouse" }).getByRole("link", { name, exact: true });
}
