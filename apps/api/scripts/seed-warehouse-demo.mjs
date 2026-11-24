// Seeds nexus_test (TEST_DATABASE_URL) for browser checks of the warehouse UI. Never point it at the shared dev DB.
// Users go in by SQL (there is no API to create the first super admin); warehouse data goes through the API.
// Idempotent: users are upserted, and warehouse data is only created when the tenant has no materials yet.
// Run from the repo root: see docs/testing/ui-4-warehouse-manual-tests.md.
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const apiDir = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(apiDir + 'package.json');
const bcrypt = require('bcryptjs');
const pg = createRequire(require.resolve('@prisma/adapter-pg'))('pg');

const DB = process.env.TEST_DATABASE_URL;
const API = process.env.API_URL ?? 'http://localhost:3100';
const PASSWORD = 'Correct-horse-9';
if (!DB) throw new Error('TEST_DATABASE_URL is required (source apps/api/.env)');
if (!/nexus_test/.test(DB)) throw new Error(`Refusing to seed ${DB}: expected the nexus_test database`);

execSync('pnpm exec prisma migrate deploy', { cwd: apiDir, env: { ...process.env, DATABASE_URL: DB }, stdio: 'inherit' });

const db = new pg.Client({ connectionString: DB });
await db.connect();
const hash = bcrypt.hashSync(PASSWORD, 10);

async function upsertUser({ tenantId = null, role, email, username, firstName, lastName, createdBy = null }) {
  const { rows } = await db.query(
    `INSERT INTO users (id, tenant_id, role, email, username, password_hash, must_change_password, first_name, last_name, created_by, updated_by, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, false, $7, $8, $9, $9, now())
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, must_change_password = false,
       failed_login_count = 0, locked_until = NULL, is_active = true, deleted_at = NULL, updated_at = now()
     RETURNING id`,
    [randomUUID(), tenantId, role, email, username, hash, firstName, lastName, createdBy],
  );
  return rows[0].id;
}

const rootId = await upsertUser({ role: 'SUPER_ADMIN', email: 'root@nexus.test', username: 'root', firstName: 'Root', lastName: 'Admin' });
await db.query(
  `INSERT INTO tenants (id, slug, name, created_by, updated_by, updated_at) VALUES ($1, 'demo-msp', 'Demo MSP', $2, $2, now())
   ON CONFLICT (slug) DO NOTHING`,
  [randomUUID(), rootId],
);
const tenantId = (await db.query(`SELECT id FROM tenants WHERE slug = 'demo-msp'`)).rows[0].id;
const people = [
  ['INVENTORY_STAFF', 'inventory', 'Ivy', 'Reyes'],
  ['VIEWER', 'viewer', 'Vic', 'Santos'],
  ['DISPATCH', 'dispatch', 'Dina', 'Cruz'],
  ['ADMIN', 'admin', 'Ana', 'Lopez'],
];
for (const [role, username, firstName, lastName] of people) {
  await upsertUser({ tenantId, role, email: `${username}@demo.test`, username, firstName, lastName, createdBy: rootId });
}
await db.end();

async function call(method, path, body, token) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(data)}`);
  return data;
}

const { accessToken: t } = await call('POST', '/auth/login', { login: 'inventory', password: PASSWORD });
const existing = await call('GET', '/materials?includeInactive=true', undefined, t);
if (existing.length) {
  console.log(`Users reset; warehouse data already present (${existing.length} materials), left as is.`);
  process.exit(0);
}

const pc = await call('POST', '/units', { name: 'pc' }, t);
const m = await call('POST', '/units', { name: 'm' }, t);
const cpe = await call('POST', '/categories', { name: 'CPE' }, t);
const cable = await call('POST', '/categories', { name: 'Cable and parts' }, t);
const main = await call('POST', '/stock-locations', { name: 'Main warehouse', type: 'WAREHOUSE' }, t);
const crew = await call('POST', '/stock-locations', { name: 'Crew Alpha', type: 'CREW' }, t);
const onu = await call('POST', '/materials', { code: 'ONU-HG8145', description: 'GPON ONU modem, dual band', unitId: pc.id, categoryId: cpe.id, kind: 'SERIALIZED' }, t);
const drop = await call('POST', '/materials', { code: 'FDC-1C', description: 'Fiber drop cable, 1 core', unitId: m.id, categoryId: cable.id, kind: 'REEL' }, t);
const conn = await call('POST', '/materials', { code: 'FC-SC-APC', description: 'Fast connector, SC/APC', unitId: pc.id, categoryId: cable.id, kind: 'BULK' }, t);

const hex = (n, w) => n.toString(16).toUpperCase().padStart(w, '0');
const serials = Array.from({ length: 30 }, (_, i) => ({
  serialNo: `HWTC${hex(0x5a3c1000 + i, 8)}`,
  macAddress: `A4:7E:39:${hex(0x10 + i, 2)}:${hex(0x20 + i, 2)}:${hex(0x30 + i, 2)}`,
}));
const today = new Date().toISOString().slice(0, 10);
await call(
  'POST',
  '/deliveries',
  {
    locationId: main.id,
    deliveryDate: today,
    mrfNumber: 'MRF-2026-0142',
    shippingNumber: 'SHP-88213',
    remarks: 'Sample delivery for browser checks',
    items: [
      { materialId: onu.id, serials },
      { materialId: drop.id, reels: [{ reelNo: 'R-0001', meters: 2000 }] },
      { materialId: conn.id, quantity: 500 },
    ],
  },
  t,
);
await call(
  'POST',
  '/transfers',
  { fromLocationId: main.id, toLocationId: crew.id, remarks: 'Issue to Crew Alpha', items: [{ materialId: onu.id, serialNos: serials.slice(0, 5).map((s) => s.serialNo) }] },
  t,
);
console.log('Seeded Demo MSP: 3 materials, 2 locations, a delivery of 30 serials + 1 reel + 500 pc, and a transfer of 5 serials to Crew Alpha.');
