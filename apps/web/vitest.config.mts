import path from "node:path";
import { defineConfig } from "vitest/config";

// Unit tests for browser code that runs without a page (VeriFi's phone code: clock, stamp, frame quality, offline queue).
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["src/**/*.spec.ts"],
    // lib/api.ts refuses to load without it; no test reaches this address.
    env: { NEXT_PUBLIC_API_URL: "http://api.test" },
  },
});
