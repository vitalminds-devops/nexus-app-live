import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/setup-db.ts'],
    // Files share one test DB and truncate it, so they must not run in parallel.
    fileParallelism: false,
  },
});
