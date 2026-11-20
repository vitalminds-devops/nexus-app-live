import { execSync } from 'node:child_process';

// Vitest globalSetup: bring the test DB to the latest migration once per run.
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is required for e2e tests');
  execSync('pnpm exec prisma migrate deploy', {
    cwd: import.meta.dirname + '/..',
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });
}
