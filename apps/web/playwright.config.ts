import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { API, REPO, WEB, testDatabaseUrl } from "./e2e/support";

// Locally TEST_DATABASE_URL and JWT_SECRET come from apps/api/.env; CI sets them directly. When both are already set,
// the file isn't read at all (agents running the tests have no access to it).
const apiEnvFile = path.join(REPO, "apps/api/.env");
if (!(process.env.TEST_DATABASE_URL && process.env.JWT_SECRET) && existsSync(apiEnvFile)) process.loadEnvFile(apiEnvFile);
// Fail before any server starts if the database isn't the test one.
const databaseUrl = testDatabaseUrl();
// No fallback secret: the API refuses to start without one, so say so here first.
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) throw new Error("JWT_SECRET is not set: browser tests need it from apps/api/.env locally or the CI environment");

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: WEB, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // Never `nest build`: it clears apps/api/dist, which the developer's own API runs from. The build info stays inside .e2e-dist for the same reason.
      // Uploads from earlier runs are cleared once, before the API starts (its local disk sets up its folders at startup).
      command:
        "node -e \"require('fs').rmSync('apps/api/.e2e-uploads',{recursive:true,force:true})\" && pnpm --filter @nexus/api exec prisma generate && pnpm --filter @nexus/api exec tsc -p tsconfig.build.json --outDir .e2e-dist --tsBuildInfoFile .e2e-dist/tsconfig.build.tsbuildinfo && node apps/api/.e2e-dist/main.js",
      cwd: REPO,
      env: {
        DATABASE_URL: databaseUrl,
        PORT: process.env.E2E_API_PORT ?? "3100",
        WEB_ORIGIN: WEB,
        COOKIE_DOMAIN: "localhost",
        UPLOADS_DIR: path.join(REPO, "apps/api/.e2e-uploads"),
        AUTH_RATE_LIMIT_MULTIPLIER: "50",
        // Never call Claude from browser tests, whatever the developer's environment says; verdicts are written to the DB.
        VERIFI_AI_ENABLED: "false",
        JWT_SECRET: jwtSecret,
      },
      // 401 counts as up for Playwright.
      url: `${API}/auth/me`,
      // Locally, an API already running on 3100 is reused: uploads are not cleared and the API is not rebuilt.
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      // Always rebuilt, so the web never carries a build pointed at another API.
      command: `pnpm exec next build && pnpm exec next start -p ${process.env.E2E_WEB_PORT ?? 3101}`,
      env: { NEXT_PUBLIC_API_URL: API, NEXT_PUBLIC_E2E_FIXTURES: "1" },
      url: `${WEB}/login`,
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
});
