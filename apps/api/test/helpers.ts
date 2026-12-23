import type { INestApplication, Type } from '@nestjs/common';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import type { Role } from '@nexus/shared';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { Env } from '../src/config/env.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

export const testEnv: Env = {
  databaseUrl: process.env.TEST_DATABASE_URL!,
  jwtSecret: 'test-secret-that-is-at-least-32-bytes-long',
  cookieDomain: 'localhost',
  webOrigin: 'http://localhost:3001',
  port: 0,
  authRateLimitMultiplier: 1,
  s3: { bucket: 'test', accessKeyId: 'test', secretAccessKey: 'test' },
};

export async function createApp(
  extraControllers: Type[] = [],
  env: Partial<Env> = {},
  extraImports: Type[] = [],
  overrides: { provide: unknown; useValue: unknown }[] = [],
): Promise<INestApplication> {
  let builder = Test.createTestingModule({
    imports: [AppModule.forRoot({ ...testEnv, ...env }), ...extraImports],
    controllers: extraControllers,
  })
    // Uploads go to memory; S3 itself is the storage library's concern.
    .overrideProvider(STORAGE_MODULE_OPTIONS)
    .useValue({ disks: { private: new InMemoryDisk() } });
  for (const o of overrides) builder = builder.overrideProvider(o.provide).useValue(o.useValue);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app, { ...testEnv, ...env });
  await app.init();
  return app;
}

export async function resetDb(prisma: PrismaService) {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'psgc_locations')`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
}

// Low cost keeps tests fast; production hashes use cost 12.
export const hash = (password: string) => bcrypt.hashSync(password, 4);

/** Logs in through the API and returns an Authorization header value. */
export async function bearer(app: INestApplication, user: { username: string | null; email: string | null }, password = DEFAULT_PASSWORD) {
  const res = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ login: user.username ?? user.email, password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return `Bearer ${res.body.accessToken}`;
}

export const DEFAULT_PASSWORD = 'Correct-horse-9';

/** A gate for tests that pause and release work across concurrent requests. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

/** Resolves once another session of the test database waits on a lock (a request queued behind a held row). */
export async function untilBlocked(prisma: PrismaService, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const [{ waiting }] = await prisma.$queryRaw<{ waiting: number }[]>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    if (waiting > 0) return;
    if (Date.now() > deadline) throw new Error(`no session blocked on a lock within ${timeoutMs} ms`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

let seq = 0;

export async function createSuperAdmin(prisma: PrismaService, password = DEFAULT_PASSWORD) {
  return prisma.user.create({
    data: {
      role: 'SUPER_ADMIN',
      email: `root${++seq}@example.test`,
      passwordHash: hash(password),
      firstName: 'Root',
      lastName: 'Admin',
      mustChangePassword: false,
    },
  });
}

export async function createTenant(prisma: PrismaService, createdById: string) {
  return prisma.tenant.create({
    data: { slug: `tenant-${++seq}`, name: `Tenant ${seq}`, createdById, updatedById: createdById },
  });
}

export async function createUser(
  prisma: PrismaService,
  opts: { tenantId: string; role: Role; password?: string; passwordHash?: string; mustChangePassword?: boolean },
) {
  return prisma.user.create({
    data: {
      tenantId: opts.tenantId,
      role: opts.role,
      username: `user${++seq}`,
      email: `user${seq}@example.test`,
      passwordHash: opts.passwordHash ?? hash(opts.password ?? DEFAULT_PASSWORD),
      firstName: 'Test',
      lastName: 'User',
      mustChangePassword: opts.mustChangePassword ?? false,
    },
  });
}
