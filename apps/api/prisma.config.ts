import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Only commands that touch the DB read it; `prisma generate` works without it.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
