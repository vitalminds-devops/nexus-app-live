# Warehouse Browser Tests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Playwright browser tests covering every check in `docs/testing/ui-4-warehouse-manual-tests.md`, run with `pnpm test:browser` locally and in GitHub CI on every pull request.

**Architecture:** One small API change (an optional `AUTH_RATE_LIMIT_MULTIPLIER`) so a fast test run isn't rate-limited. Playwright lives in `apps/web` (`playwright.config.ts`, `e2e/`); its `webServer` builds and starts a test API (port 3100, test DB, separate `.e2e-dist` build) and a production web build (port 3101). Each spec file resets the test DB, runs the demo seed, signs in one live browser context per role, and runs its checks in order.

**Tech Stack:** `@playwright/test` (Chromium), Next.js 16, NestJS + Vitest e2e, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-11-24-warehouse-browser-tests-design.md`

## Global Constraints

- Test database only: refuse any `TEST_DATABASE_URL` that doesn't contain `nexus_test`.
- Never touch ports 3000/3001, the shared dev DB, or `apps/api/dist` (no `pnpm build` / `nest build` for the test API).
- Only new dependency: `@playwright/test` as a dev dependency of `apps/web`. Chromium only.
- No saved storage state: one live browser context per role per spec file (refresh tokens rotate on every page load).
- `AUTH_RATE_LIMIT_MULTIPLIER`: optional positive integer, default `1`; the API refuses to start on any other value; only the test API sets it (`50`).
- Each spec file: `test.describe.configure({ mode: 'serial' })`, reset + seed in `beforeAll`, contexts closed in `afterAll`.
- Locators: roles and visible text first; add an `aria-label` to the app only where a control has no accessible name.
- Expected numbers are literals with a comment naming the seed step they come from.
- `retries: 0` locally, `1` in CI; 1 worker.

## Review Focus

1. **A stale web build pointed at the wrong API** (e.g. a `.next` built for port 3000): every test fails confusingly. The config always rebuilds the web (`reuseExistingServer: false` for web). Pinned in Task 2 (config).
2. **Running against a non-test DB** (someone's `TEST_DATABASE_URL` points at dev): the reset would wipe it. The reset helper throws unless the URL contains `nexus_test`. Pinned in Task 2 (`resetAndSeed` guard).
3. **The multiplier mis-set in production** (`AUTH_RATE_LIMIT_MULTIPLIER=0`, `abc`, `-1`): must not silently disable or break limits; startup fails. Pinned in Task 1 (env unit tests).
4. **A failing test leaves later files with dirty data:** each file resets first, so one failure can't cascade into other files. Pinned in Task 2 (reset in every file's `beforeAll`, checked by running files in a different order once).
5. **Toasts or async lookups racing assertions** (debounced 400 ms lookups, toasts that disappear): use Playwright's auto-waiting `expect(...).toBeVisible()/toHaveText()`; never fixed `waitForTimeout` except where the app's own debounce must elapse. Pinned in every spec task's verification (`grep -n waitForTimeout` must show only commented debounce waits).

---

### Task 1: API rate-limit multiplier (test-only) and a `sales` seed user

**Files:**
- Modify: `apps/api/src/config/env.ts` (`Env.authRateLimitMultiplier: number`, parsed in `loadEnv`), `apps/api/.env.example`
- Create: `apps/api/src/auth/rate-limit.ts`
- Modify: `apps/api/src/auth/auth.controller.ts` (the three `@Throttle` limits), `apps/api/src/app.setup.ts` (`configureApp` sets the multiplier)
- Modify: `apps/api/test/helpers.ts` (`testEnv.authRateLimitMultiplier = 1`; `createApp(extraControllers = [], env: Partial<Env> = {})` merges overrides)
- Modify: `apps/api/scripts/seed-warehouse-demo.mjs` (add `['SALES_AGENT', 'sales', 'Sam', 'Villa']` to `people`)
- Test: `apps/api/src/config/env.spec.ts` (create if missing), `apps/api/test/auth.e2e-spec.ts`

**Interfaces:**
- Produces: `setAuthRateLimitMultiplier(n: number): void` and `authLimit(base: number): () => number` in `auth/rate-limit.ts` (module-level value, default 1; `authLimit` returns a Throttler `Resolvable<number>` reading it at request time). Decorators become `limit: authLimit(5)`, `authLimit(30)`, `authLimit(5)` (ttl unchanged). `configureApp(app, env)` calls `setAuthRateLimitMultiplier(env.authRateLimitMultiplier)`.

- [ ] **Step 1: Failing tests**

```ts
// env.spec.ts
const base = { DATABASE_URL: 'x', JWT_SECRET: 'x'.repeat(32), COOKIE_DOMAIN: 'localhost', WEB_ORIGIN: 'http://x', UPLOADS_DIR: 'u' };
it('defaults the auth rate-limit multiplier to 1', () => expect(loadEnv(base).authRateLimitMultiplier).toBe(1));
it('accepts a positive integer multiplier', () => expect(loadEnv({ ...base, AUTH_RATE_LIMIT_MULTIPLIER: '50' }).authRateLimitMultiplier).toBe(50));
it.each(['0', '-1', '1.5', 'abc', ''])('refuses multiplier %s', (v) =>
  expect(() => loadEnv({ ...base, AUTH_RATE_LIMIT_MULTIPLIER: v })).toThrow(/AUTH_RATE_LIMIT_MULTIPLIER/));
```
(Adjust `base` to the real required keys in `env.ts`; an empty string counts as "set to something invalid".)

```ts
// auth.e2e-spec.ts (new describe)
it('keeps 5 logins a minute by default', async () => { /* 5 wrong-password logins for one login name → 401; 6th → 429 */ });
it('multiplies the login limit when AUTH_RATE_LIMIT_MULTIPLIER is set', async () => {
  const app2 = await createApp([], { authRateLimitMultiplier: 2 });
  // 10 wrong-password logins → 401 each; 11th → 429
  await app2.close();
});
```
Restore the multiplier to 1 after the second test (`setAuthRateLimitMultiplier(1)`), since it is module-level.

- [ ] **Step 2: Run** `pnpm --filter @nexus/api test` and the auth e2e file (`cd apps/api; set -a; . ./.env; set +a; pnpm exec vitest run --config ./vitest.config.e2e.ts test/auth.e2e-spec.ts`): the new tests FAIL.
- [ ] **Step 3: Implement** per Interfaces. `.env.example`: a commented `# AUTH_RATE_LIMIT_MULTIPLIER=50` with "Test-only: raises the login/refresh limits for the browser tests. Never set in production."
- [ ] **Step 4: Run** unit tests, the auth e2e file, then the full API e2e suite once: PASS (the reports "download as xlsx" failure is pre-existing; note it). `pnpm --filter @nexus/api lint && pnpm --filter @nexus/api typecheck`.
- [ ] **Step 5: Commit** `feat(api): test-only auth rate-limit multiplier; demo seed adds a sales user`.

---

### Task 2: Playwright harness and the Roles spec

**Files:**
- Modify: `apps/web/package.json` (devDependency `@playwright/test`, script `"test:browser": "playwright test"`), root `package.json` (`"test:browser": "pnpm --filter @nexus/web test:browser"`), `.gitignore` (`apps/web/playwright-report/`, `apps/web/test-results/`, `apps/api/.e2e-dist/`, `apps/api/.e2e-uploads/`)
- Create: `apps/web/playwright.config.ts`, `apps/web/e2e/support.ts`, `apps/web/e2e/roles.spec.ts`
- Modify: `apps/web/eslint.config.mjs` / `tsconfig.json` only if needed so `e2e/` lints and typechecks

**Interfaces:**
- Produces (in `e2e/support.ts`):
  - `export const WEB = 'http://localhost:3101'`, `API = 'http://localhost:3100'`, `PASSWORD = 'Correct-horse-9'`.
  - `resetAndSeed(): Promise<void>` — throws unless `process.env.TEST_DATABASE_URL` contains `nexus_test`; truncates every table except `_prisma_migrations` and `psgc_locations` (same query as `apps/api/test/helpers.ts` `resetDb`, via `pg` resolved from `apps/api` like the seed script does); then runs `node apps/api/scripts/seed-warehouse-demo.mjs` with `API_URL=API` and the test DB env, failing loudly on a non-zero exit.
  - `signIn(browser: Browser, username: 'inventory' | 'viewer' | 'dispatch' | 'admin' | 'root' | 'sales'): Promise<Page>` — new context (viewport 1440×900), signs in through `/login` ("Email or username", "Password", "Sign in"), waits for the app shell, returns the page.
  - `warehouseTab(page: Page, name: string)` — the tab link in the `navigation` named "Warehouse".
- Config: `testDir: 'e2e'`, `workers: 1`, `fullyParallel: false`, `retries: process.env.CI ? 1 : 0`, `use: { baseURL: WEB, trace: 'retain-on-failure', screenshot: 'only-on-failure' }`, `reporter: [['list'], ['html', { open: 'never' }]]`, Chromium project only. Load `apps/api/.env` with `process.loadEnvFile` when present (CI sets env directly). `webServer`:
  1. API: `pnpm --filter @nexus/api exec prisma generate && pnpm --filter @nexus/api exec tsc -p tsconfig.build.json --outDir .e2e-dist && node apps/api/.e2e-dist/main.js` (confirm the entry path produced by `rootDir: ./src`; run from the repo root), env `DATABASE_URL=TEST_DATABASE_URL`, `PORT=3100`, `WEB_ORIGIN=http://localhost:3101`, `COOKIE_DOMAIN=localhost`, `UPLOADS_DIR=<repo>/apps/api/.e2e-uploads`, `AUTH_RATE_LIMIT_MULTIPLIER=50`, `JWT_SECRET` from env; `url: 'http://localhost:3100/auth/me'` accepting 401 as "up" (use `port: 3100` if `url` can't accept 401); `reuseExistingServer: !process.env.CI`; timeout 180 s.
  2. Web: `pnpm exec next build && pnpm exec next start -p 3101` in `apps/web`, env `NEXT_PUBLIC_API_URL=http://localhost:3100`; `reuseExistingServer: false`; timeout 300 s.

- [ ] **Step 1: Install** `pnpm --filter @nexus/web add -D @playwright/test` and `pnpm --filter @nexus/web exec playwright install chromium`.
- [ ] **Step 2: Write `roles.spec.ts`** (serial; `beforeAll`: `resetAndSeed()`, sign in `viewer`, `dispatch`, `root`, `sales`):
  - `viewer`: on `/warehouse/setup`, tabs Materials/Units/Categories/Locations visible, Tools absent; across Stock, Deliveries, Movements, Serials & reels, Usage, Recoveries, Setup: no "New delivery", "New transfer", "Adjust stock", "Record recovery", "Undo usage", "New …" buttons.
  - `dispatch`: tab bar has no "Recoveries"; no warehouse create/adjust buttons (Usage's "Undo usage" is covered in `usage.spec.ts`).
  - `root`: `/warehouse` shows "Pick a tenant in the sidebar to see its warehouse."; after picking "Demo MSP" in the sidebar, the Stock table shows ONU-HG8145.
  - `sales`: `/warehouse` shows "This page does not exist, or your role cannot open it."
- [ ] **Step 3: Run** `pnpm test:browser` from the repo root: the servers start, `roles.spec.ts` passes. Run it twice in a row (the second run reuses nothing stale and still passes).
- [ ] **Step 4: Check the guard:** `TEST_DATABASE_URL=postgresql://x@localhost/nexus pnpm test:browser` fails fast with the guard's message and touches nothing.
- [ ] **Step 5:** `pnpm --filter @nexus/web lint && pnpm --filter @nexus/web typecheck`; commit `test(web): Playwright harness and warehouse role checks`.

---

### Task 3: Stock, Movements, Serials & reels, Setup specs

**Files:** Create `apps/web/e2e/stock.spec.ts`, `movements.spec.ts`, `serials.spec.ts`, `setup.spec.ts`
**Interfaces:** Consumes `resetAndSeed`, `signIn`, `warehouseTab`, `WEB` (Task 2).

Each file: serial mode, `beforeAll` reset + sign in `inventory`. Tests, one per checklist line (names follow the checklist):
- [ ] **stock.spec.ts:** KPI cards — ONU "25" in warehouses and "3" with crews (seed: 30 delivered, 5 to Crew Alpha, 2 installed by usages); click ONU-HG8145 → panel shows balances per location, latest movements, Installed 2 / Defective 0 / Pulled out 0; Adjust stock → FC-SC-APC, Main warehouse, `-1`, reason, Confirm → FC-SC-APC warehouse column reads 479 (seed: 500 − 20 transferred to Crew Alpha, − 1).
- [ ] **movements.spec.ts:** pick material ONU-HG8145, `page.reload()`, the filter select still shows it and rows are ONU only; an incoming row shows `+` in an element with class `text-success` and an outgoing row shows `−` (U+2212); a Delivery row's source link goes to `/warehouse/deliveries?open=` and opens that delivery's panel; from Stock, ONU panel "View all" lands on Movements filtered to ONU.
- [ ] **serials.spec.ts:** search `hwtc5a3c10` → rows include `HWTC5A3C1010`; status filter "Installed" → `HWTC5A3C1000`, `HWTC5A3C1001` only; location filter Crew Alpha → only crew serials; Next then Previous (30 serials + any > 25 rows) changes then restores the first row; Reels tab shows `R-0001`.
- [ ] **setup.spec.ts:** create unit "box", category "Test kit", location "Branch store" (Warehouse), material "TST-1" (Bulk, unit box) → Stock lists TST-1 with zeros; edit TST-1, untick Active → gone from Stock and from the New transfer "Add material" picker; "Show inactive" lists it again; create unit "pc" again → the API's duplicate message is shown.
- [ ] **Run** `pnpm test:browser` (all four plus roles): PASS. `grep -n waitForTimeout apps/web/e2e` shows none or only commented debounce waits. Lint/typecheck. Commit `test(web): stock, movements, serials and setup browser tests`.

---

### Task 4: Deliveries and Transfers specs

**Files:** Create `apps/web/e2e/deliveries.spec.ts`, `transfers.spec.ts`, `apps/web/e2e/fixtures/sample.pdf` (a tiny valid PDF)
**Interfaces:** as Task 3.

- [ ] **deliveries.spec.ts** (inventory): New delivery with no location → "Pick a location to save."; pick Main warehouse, add ONU-HG8145, paste `NEW-001\tAA:00:00:00:00:01\nNEW-002\n\nNEW-001`, Add → exactly 2 rows and "Scanned twice"; type `HWTC5A3C1010` + Enter → row "Already in stock records", the scan input is still focused (`toBeFocused()`), Save disabled and "Remove the flagged serials to save."; remove that row, Save delivery → URL `?open=`, toast "Delivery saved. Attach its documents here.", panel lists NEW-001 and NEW-002; upload `fixtures/sample.pdf` → listed; download → `page.waitForEvent('download')` with suggested filename `sample.pdf`; delete with confirm → gone; open New delivery again → location empty and no items (form cleared after save).
- [ ] **transfers.spec.ts** (inventory; second page from the same context for the race): Main warehouse → Crew Alpha, remark "Issue", add ONU; scan `HWTC5A3C1006` → no problem badge; `HWTC5A3C1001` → "Installed" or "At Crew Alpha" (seed installs 1000/1001 — use `HWTC5A3C1003`, which the seed leaves at Crew Alpha, for the "At Crew Alpha" case); `hwtc5a3c1007` → matches, no badge; remove the bad row, Save transfer → URL `/warehouse/movements`, toast "Transfer saved"; race: pages A and B both scan `HWTC5A3C1008` (A also `HWTC5A3C1009`), save B, then save A → A's `HWTC5A3C1008` row reads "At Crew Alpha", `HWTC5A3C1009` row has no badge, remark still filled; bulk: FC-SC-APC quantity 999 → warning "above Available", Save → error toast; open New transfer again → from/to/remarks empty.
- [ ] **Run** all specs: PASS; lint/typecheck; commit `test(web): deliveries and transfers browser tests`.

---

### Task 5: Usage and Recoveries specs

**Files:** Create `apps/web/e2e/usage.spec.ts`, `recoveries.spec.ts`
**Interfaces:** as Task 3.

- [ ] **usage.spec.ts** (inventory; plus `dispatch`, `viewer` contexts for the last checks): the tab order is Setup, Stock, Serials & reels, Deliveries, Movements, Usage, Recoveries; two rows Maria Dela Cruz and Jose Rizal with "Repair", an account no., "Crew Alpha", "2 materials · 1 serial", "Dina Cruz"; material FC-SC-APC + search `hwtc5a3c1000` → only Maria with column "FC-SC-APC" = "2 pc"; reload keeps both; clear; click Maria's JO number → job order panel opens, URL still `/warehouse/usage`; click Jose's date → side panel lists ONU-HG8145 `HWTC5A3C1001` 1 pc and FC-SC-APC 2 pc, encoded by; Show reversed → Lena Bautista row with "Reversed" badge, panel "Reversed by Dina Cruz on …: Encoded on the wrong job order", no "Undo usage"; Jose's panel → Undo usage → dialog text `Return 2 materials to Crew Alpha and reopen ` … ` for encoding?`, the dialog text is focused, confirm disabled and "A reason is required." until a reason is typed; confirm → toast "Usage undone. Items returned to Crew Alpha.", panel shows Reversed with "Ivy Reyes" and the reason; Serials & reels shows `HWTC5A3C1001` Good at Crew Alpha; `dispatch` sees "Undo usage" on Maria's panel; `viewer` sees the tab but no "Undo usage"; at 375×800: Date/Job order/Customer/Used headers visible, Crew/Encoded by/Status hidden, the panel's width equals the viewport and its own "Close" button is visible.
- [ ] **recoveries.spec.ts** (inventory; `dispatch`, `viewer`): Record recovery → customer search "Maria" → pick Maria Dela Cruz; serial `HWTC5A3C1000` → no warning; location Main warehouse; save → row with Maria and `HWTC5A3C1000`; Serials & reels: `HWTC5A3C1000` "Terminated" at Main warehouse; record `HWTC5A3C1000` again → refused (error shown); serial `HWTC5A3C1010` → "Not installed (Good)"; Usage → Maria's panel → Undo usage with a reason → dialog shows "An installed serial has changed since; reverse by hand", Maria's row still live; `dispatch`: no Recoveries tab; `viewer`: Recoveries list visible, no "Record recovery".
- [ ] **Run** all specs: PASS; lint/typecheck; commit `test(web): usage and recoveries browser tests`.

---

### Task 6: Phone-width spec, checklist alignment, CI

**Files:** Create `apps/web/e2e/phone.spec.ts`; Modify `docs/testing/ui-4-warehouse-manual-tests.md`, `.github/workflows/ci.yml`, `CLAUDE.md` (Commands: `pnpm test:browser`)

- [ ] **phone.spec.ts** (inventory, context viewport 375×800): Warehouse tab bar nav `scrollWidth > clientWidth`; the four KPI cards form 2 columns × 2 rows (bounding boxes) and each label is one line (label box height ≈ one line-height); for every warehouse route (`/warehouse`, `/warehouse/setup`, `/warehouse/serials`, `/warehouse/deliveries`, `/warehouse/deliveries/new`, `/warehouse/transfers/new`, `/warehouse/movements`, `/warehouse/usage`, `/warehouse/recoveries`) `document.documentElement.scrollWidth <= window.innerWidth`; clicking ONU-HG8145 opens a panel as wide as the viewport with its own "Close" button.
- [ ] **Checklist:** update the numbers to the current seed (ONU 25 / 3 with crews; FC-SC-APC 479 after −1; the "At Crew Alpha" serial `HWTC5A3C1003`), add a line at the top: "Automated by `pnpm test:browser` (apps/web/e2e); use this list for a manual pass."
- [ ] **CI** (`.github/workflows/ci.yml`, after `pnpm test:e2e`): cache `~/.cache/ms-playwright` keyed on the `@playwright/test` version; `pnpm --filter @nexus/web exec playwright install --with-deps chromium`; `pnpm test:browser` with env `JWT_SECRET: e2e-browser-secret-that-is-at-least-32-bytes`, `CI: true` (TEST_DATABASE_URL already set); `actions/upload-artifact@v4` of `apps/web/playwright-report/` with `if: failure()`.
- [ ] **CLAUDE.md** Commands: `pnpm test:browser   # warehouse browser tests (Playwright) against TEST_DATABASE_URL`.
- [ ] **Run** the full local check: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:browser` (then `pnpm test:e2e`, which truncates the test DB). All pass except the known reports xlsx e2e failure. Commit `test(web): phone-width checks; CI runs the browser tests`.
