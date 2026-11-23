// Seeds a tenant's plans and sales sources from a JSON file (see seed-data/sales-catalog.json):
//   TENANT_SLUG=… node --env-file=.env dist/scripts/seed-sales-catalog.js seed-data/sales-catalog.json
// Safe to re-run: names the tenant already has are skipped, never overwritten.
import { readFile } from 'node:fs/promises';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { PG_SESSION } from '../prisma/prisma.service.js';

interface SalesCatalog {
  plans: Record<string, string[]>;
  salesSources: string[];
}

const { DATABASE_URL, TENANT_SLUG } = process.env;
const file = process.argv[2];
if (!DATABASE_URL || !TENANT_SLUG || !file) {
  throw new Error('DATABASE_URL and TENANT_SLUG are required, plus the catalog file path as an argument');
}
const catalog = JSON.parse(await readFile(file, 'utf8')) as SalesCatalog;

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL, ...PG_SESSION }) });
try {
  const tenant = await prisma.tenant.findUnique({ where: { slug: TENANT_SLUG } });
  if (!tenant) throw new Error(`No tenant with slug ${TENANT_SLUG}`);
  const admin = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' }, orderBy: { createdAt: 'asc' } });
  if (!admin) throw new Error('Create the SUPER_ADMIN first (create-super-admin)');
  const stamp = { tenantId: tenant.id, createdById: admin.id, updatedById: admin.id };

  const plans = await prisma.plan.createMany({
    data: Object.entries(catalog.plans).flatMap(([family, names]) => names.map((name) => ({ ...stamp, family, name }))),
    skipDuplicates: true,
  });
  const sources = await prisma.salesSource.createMany({
    data: catalog.salesSources.map((name) => ({ ...stamp, name })),
    skipDuplicates: true,
  });
  console.log(`${tenant.name}: added ${plans.count} plans and ${sources.count} sales sources`);
} finally {
  await prisma.$disconnect();
}
