import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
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
};

export async function createApp(extraControllers: Type[] = []): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot(testEnv)],
    controllers: extraControllers,
  }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app, testEnv);
  await app.init();
  return app;
}

export async function resetDb(prisma: PrismaService) {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
}

// Low cost keeps tests fast; production hashes use cost 12.
export const hash = (password: string) => bcrypt.hashSync(password, 4);

let seq = 0;

export async function createSuperAdmin(prisma: PrismaService, password = 'Super-admin-pass-1') {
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
      passwordHash: opts.passwordHash ?? hash(opts.password ?? 'Correct-horse-9'),
      firstName: 'Test',
      lastName: 'User',
      mustChangePassword: opts.mustChangePassword ?? false,
    },
  });
}
