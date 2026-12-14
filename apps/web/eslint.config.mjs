import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // VeriFi area boundaries (docs/verifi/verifi-rebuild.md § 2.2). [(] [)] match the route group's literal parentheses.
  {
    files: ["src/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [{ group: ["**/[(]verifi[)]/**"], message: "Nexus must not import VeriFi internals." }] }] },
  },
  {
    files: ["src/app/[(]verifi[)]/**/_shared/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [{ group: ["**/_features/**"], message: "_shared must not depend on features." }] }] },
  },
  {
    files: ["src/app/[(]verifi[)]/**/_features/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [{ group: ["../*/components/*", "../*/api", "../*/hooks"], message: "Import another feature through its index.ts." }] }] },
  },
  {
    files: ["src/app/[(]verifi[)]/**/page.tsx", "src/app/[(]verifi[)]/**/layout.tsx"],
    rules: { "no-restricted-globals": ["error", { name: "fetch", message: "Fetch in _features/*/api.ts." }] },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Playwright output.
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
