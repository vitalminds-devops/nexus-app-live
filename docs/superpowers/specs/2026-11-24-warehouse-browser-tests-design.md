# Warehouse browser tests (Playwright): design

Date: 2026-11-24. Status: draft for approval.

## Intent

Automate the manual checklist `docs/testing/ui-4-warehouse-manual-tests.md` as Playwright browser tests, so warehouse bugs are caught **before anything merges to `main`** (user's goal). Every check in the checklist is covered (user: "make sure the tests covered everything"). They run in two places (user: "do both"): GitHub CI on every pull request and push to `main`, and locally with one command.

## Goals

- Every checklist item (sections 2–4: Stock, New delivery, New transfer, Movements, Serials & reels, Setup, Usage, Recoveries, Roles, Phone width) has a test; the mapping below is the contract.
- `pnpm test:browser` from the repo root runs everything locally, starting what it needs.
- CI runs the same suite after the API e2e tests and uploads the Playwright HTML report (with screenshots and traces) when a test fails.
- Deterministic: a re-run on the same commit gives the same result.

## Non-goals / anti-goals

- Not a replacement for the API e2e tests (Vitest); browser tests check screens and flows, not every API edge.
- No pixel/screenshot comparison. "Looks" checks become assertions on text, ARIA state and the CSS class/token used (e.g. `text-success`).
- Never touch the shared dev database or the user's own servers on ports 3000/3001; never overwrite `apps/api/dist` (the user's `nest start --watch` on 3000 runs from it — it died once when a test build overwrote it).
- No other browsers than Chromium for now; no visual regression service.

## Approach (picked: A)

- **A. Playwright inside `apps/web` (picked).** `apps/web/e2e/*.spec.ts`, config `apps/web/playwright.config.ts`, dev dependency `@playwright/test` in `apps/web`.
- B. Separate `packages/e2e` package: cleaner deps, but one more package and no place for it in the repo layout. Not picked.
- C. Drive a browser from the API's Vitest e2e setup: no web server there, can't test the real screens. Dropped.

## Environment

- **Database:** the test database only (`TEST_DATABASE_URL`, must contain `nexus_test`; refuse anything else, like the seed script does).
- **API:** `prisma generate`, then built with `tsc -p tsconfig.build.json --outDir .e2e-dist` (never `pnpm build`/`nest build`: they write and clear `apps/api/dist`, which `nest-cli.json` deletes on build), started with `node .e2e-dist/main.js` (builder confirms the entry path) on **port 3100**, `AUTH_RATE_LIMIT_MULTIPLIER=50`, env `DATABASE_URL=$TEST_DATABASE_URL`, `PORT=3100`, `WEB_ORIGIN=http://localhost:3101`, `COOKIE_DOMAIN=localhost`, `UPLOADS_DIR=<temp dir>` (local-disk uploads; no S3), `JWT_SECRET` from `apps/api/.env` locally or a fixed test value of at least 32 bytes in CI. Exact build command left to the builder, under the "never write `apps/api/dist`" rule.
- **Web:** `next build` with `NEXT_PUBLIC_API_URL=http://localhost:3100`, then `next start -p 3101` (production build: closest to what ships; avoids the Next dev lock when the user's `next dev` runs on 3001).
- Playwright's `webServer` starts the API first, then the web; the per-file reset runs only once the API answers (the seed logs in through it). The web is always rebuilt (never reused), so it can't carry a build pointed at another API; the API may be reused locally.
- **Data:** a reset helper truncates every table except `_prisma_migrations` and `psgc_locations` (same SQL and exclusions as `apps/api/test/helpers.ts` `resetDb`) and runs `apps/api/scripts/seed-warehouse-demo.mjs`. It runs **before each spec file** (each file starts from the same known data, so files are independent and order doesn't matter). Tests run with **1 worker**, files sequential (they share one database). The seed gains a `sales` user (`SALES_AGENT`) for the role check.
- **Sign-in (my call, after the builder check):** the refresh token rotates on every use (`AuthService.refresh`) and the web keeps the access token in memory only, so every page load or reload calls `/auth/refresh`; a saved storage state works once and then logs the user out. So each spec file, after its reset, opens **one live browser context per role it uses**, signs in through the login page once, and keeps that context (and its pages) for all of the file's tests. Reloads inside a live context are fine. No saved storage state.
- **Rate limits (user's decision):** login is limited to 5/min per IP + login name and refresh to 30/min per IP (`auth.controller.ts`, `auth.module.ts`); a test run exceeds 30 refreshes a minute. Add an optional env variable **`AUTH_RATE_LIMIT_MULTIPLIER`** (positive integer, default **1**; the API fails at startup if it is set to anything else) that multiplies the login, refresh and change-password limits. Only the browser-test API sets it (`50`). Production and every existing environment keep today's limits. API e2e tests: with the default, the 6th login in a minute still gets 429; with the multiplier set, it doesn't. Documented in `apps/api/.env.example` as test-only.
- **Order inside a file (my call):** each file runs in serial mode (`test.describe.configure({ mode: 'serial' })`) because its steps follow the checklist and change data in sequence; a failure skips the rest of that file. A CI retry re-runs the file from its reset.
- **Expected numbers (my call):** counts are written in the tests with a comment naming the seed step they come from (the seed is deterministic), e.g. ONU: 25 in warehouses, 3 with crews after the two installed usages.

## Test map (contract)

One spec file per section; test names follow the checklist wording.

| File | Tests (each checklist line is one test or one clearly named step) |
|---|---|
| `stock.spec.ts` | cards show ONU 25 in warehouses / 5 with crews (with the seed's usages: 25 and 3 — the builder asserts what the seed produces, computed from the seed, not hard-coded guesses); selecting a material shows balances, latest movements and installed/defective/pulled out; adjust FC-SC-APC −1 → 499 (minus what the seed moved) |
| `deliveries.spec.ts` | "Pick a location to save." hint; paste 3 lines → 2 rows + "Scanned twice"; scan `HWTC5A3C1010` → "Already in stock records", focus kept, Save disabled + hint; remove, save → detail panel opens; PDF upload, download (assert the download event and file name), delete with confirm; form is empty again after save (bug fixed in `a98fca6`) |
| `transfers.spec.ts` | scan OK / "At Crew Alpha" / lowercase match; remove bad row, save → Movements with new rows; two-page race: second save marks only that row, other rows unchanged; bulk over "Available" → warning, server refusal toast; form empty after save |
| `movements.spec.ts` | material filter survives reload; `+` with success class for in, `−` (U+2212) for out; delivery row links to its delivery; "View all" from the Stock panel lands filtered |
| `serials.spec.ts` | lowercase search finds serials; status and location filters; Next/Previous past 25 rows; Reels tab shows R-0001 |
| `setup.spec.ts` | create unit, category, location, material → material on Stock with zeros; deactivate → gone from Stock and pickers, "Show inactive" brings it back; duplicate name shows the API message |
| `usage.spec.ts` | tab between Movements and Recoveries; Maria + Jose rows with Repair, account no., Crew Alpha, "2 materials · 1 serial", Dina Cruz; FC-SC-APC + `hwtc5a3c1000` → only Maria with "2 pc" column, filters survive reload; JO number opens job order panel in place; date opens side panel with lines; Show reversed → Lena with Reversed badge, reason line, no Undo; Undo Jose: dialog text, disabled until reason, toast, panel shows Reversed, serial back to Good at Crew Alpha; dispatch sees Undo, viewer doesn't; 375 px columns and full-width panel |
| `recoveries.spec.ts` | record Maria's `HWTC5A3C1000` → listed, serial Terminated at Main warehouse; same serial again refused; `HWTC5A3C1010` → "Not installed (Good)"; Undo Maria's usage afterwards → "An installed serial has changed since; reverse by hand"; dispatch has no Recoveries tab, viewer no Record button |
| `roles.spec.ts` | viewer: all tabs except Setup → Tools, no action buttons; dispatch: no Recoveries tab, no warehouse action buttons (Undo usage is the one exception — dispatch has usage update); root: "Pick a tenant…" then Demo MSP data after picking; sales: "/warehouse" shows "This page does not exist, or your role cannot open it." |
| `phone.spec.ts` | at 375 px: tab bar scrolls sideways (scrollWidth > clientWidth on the nav); KPI cards 2×2 and labels one line (bounding boxes); page never scrolls sideways (`document.documentElement.scrollWidth <= innerWidth`) on every warehouse route; material panel opens full width with its own Close button |

The checklist's own exact numbers (e.g. "25 in warehouses, 5 with crews", "499") were written before the seed gained usages; the tests assert the numbers the current seed produces, and the checklist is corrected to match in the same change.

## Commands and CI

- Root `package.json`: `"test:browser": "pnpm --filter @nexus/web test:browser"`; `apps/web`: `"test:browser": "playwright test"`. First run locally: `pnpm --filter @nexus/web exec playwright install chromium`.
- `.github/workflows/ci.yml`: after `pnpm test:e2e`, install Chromium (`playwright install --with-deps chromium`), run `pnpm test:browser` with the CI env (Postgres service already there; `TEST_DATABASE_URL` set; add a test `JWT_SECRET`), and `actions/upload-artifact` the `playwright-report/` on failure. Cache Playwright browsers.
- `.gitignore`: `playwright-report/`, `test-results/`, `.e2e-dist/`, the uploads temp dir.
- The manual checklist links to the browser tests and keeps only what they can't cover (none expected).

## Constraints

- `CLAUDE.md`: lint, typecheck and tests must pass before pushing; the browser tests join that list.
- No new dependency except `@playwright/test` (dev, `apps/web`). One API change: the optional `AUTH_RATE_LIMIT_MULTIPLIER` above.
- Locators prefer roles and visible text (`getByRole`, `getByText`), matching what a user sees; no test ids unless a control has no accessible name (then add an `aria-label`, which also fixes accessibility).

## Left to the builder

- The exact API build command for the separate output folder, and the temp uploads dir.
- Whether sign-in happens per file or per role after each reset (within the rate limit).
- Splitting a long spec file into two if it reads better.
- Timeouts and retries: `retries: 0` locally, `retries: 1` in CI (a retry that passes is reported as flaky, not hidden).
