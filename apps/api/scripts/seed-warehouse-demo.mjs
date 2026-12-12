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
const dispatchFixture = process.env.SEED_DISPATCH_FIXTURE === '1';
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
  ['BC_OFFICER', 'care', 'Bea', 'Reyes'],
  ['ADMIN', 'admin', 'Ana', 'Lopez'],
  ['TECHNICIAN', 'tech', 'Teo', 'Ramos'],
  ['TECHNICIAN', 'tech-member', 'Lia', 'Cruz'],
  ['SALES_AGENT', 'sales', 'Sam', 'Villa'],
  ['SALES_SUPPORT', 'sales-support', 'Sofia', 'Reyes'],
];
const ids = {};
if (dispatchFixture) {
  people.push(
    ['TECHNICIAN', 'tech-next', 'Nico', 'Reyes'],
    ['TECHNICIAN', 'tech-next-member', 'Mia', 'Lopez'],
    ['TECHNICIAN', 'tech-driver', 'Rene', 'Santos'],
  );
}
for (const [role, username, firstName, lastName] of people) {
  ids[username] = await upsertUser({ tenantId, role, email: `${username}@demo.test`, username, firstName, lastName, createdBy: rootId });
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
} else {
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
}

// Usages for the Usage tab, Recoveries and the JO Materials section, put in through the API.
const { accessToken: admin } = await call('POST', '/auth/login', { login: 'admin', password: PASSWORD });
const { accessToken: dispatch } = await call('POST', '/auth/login', { login: 'dispatch', password: PASSWORD });
if ((await call('GET', '/usages?includeReversed=true', undefined, t)).length) {
  console.log('Usages already present, left as is.');
} else {
  const byCode = Object.fromEntries((await call('GET', '/materials', undefined, t)).map((x) => [x.code, x]));
  const crewLoc = (await call('GET', '/stock-locations', undefined, t)).find((l) => l.name === 'Crew Alpha');
  const leaderId = ids.tech;
  const crews = await call('GET', '/crews', undefined, dispatch);
  const crew = crews.find((c) => c.name === 'Crew Alpha') ??
    (await call('POST', '/crews', { name: 'Crew Alpha', leaderId, memberIds: [ids['tech-member']], stockLocationId: crewLoc.id }, dispatch));
  const main = (await call('GET', '/stock-locations', undefined, t)).find((l) => l.name === 'Main warehouse');
  await call('POST', '/transfers', { fromLocationId: main.id, toLocationId: crewLoc.id, remarks: 'Connectors for Crew Alpha', items: [{ materialId: byCode['FC-SC-APC'].id, quantity: 20 }] }, t);

  // Jose has a phone number for the technician's Call button.
  const people = [['Maria', 'Dela Cruz'], ['Jose', 'Rizal', '09175550102'], ['Lena', 'Bautista']];
  const jos = [];
  for (const [i, [firstName, lastName, mobileNumber]] of people.entries()) {
    const customer = await call('POST', '/customers', { firstName, lastName, mobileNumber }, admin);
    const jo = await call('POST', '/job-orders', { type: 'REPAIR', customerId: customer.id }, dispatch);
    const dispatched = await call('POST', `/job-orders/${jo.id}/transitions`, { to: 'DISPATCHED', crewId: crew.id }, dispatch);
    await call('POST', `/job-orders/${jo.id}/transitions`, {
      to: 'RESOLVED', accountNumber: `ACC-DEMO-${1001 + i}`, completedAt: new Date(Date.now() + 60_000), expectedDispatchId: dispatched.openDispatchId,
    }, dispatch);
    const serialNo = `HWTC5A3C100${i}`;
    const [serial] = await call('GET', `/serials?serialNo=${serialNo}`, undefined, t);
    await call('POST', `/job-orders/${jo.id}/usage`, { items: [{ materialId: byCode['ONU-HG8145'].id, serialId: serial.id }, { materialId: byCode['FC-SC-APC'].id, quantity: 2 }] }, dispatch);
    jos.push({ jo, serialNo, name: `${firstName} ${lastName}` });
  }
  await call('POST', `/job-orders/${jos[2].jo.id}/usage/reverse`, { reason: 'Encoded on the wrong job order' }, dispatch);
  // For the JO sheet's Pull-out tab: resolved, so the unit can be received; no record yet.
  const pullOut = await call('POST', '/job-orders', { type: 'MODEM_PULL_OUT', customerId: jos[1].jo.customerId }, dispatch);
  const dispatchedPullOut = await call('POST', `/job-orders/${pullOut.id}/transitions`, { to: 'DISPATCHED', crewId: crew.id }, dispatch);
  await call('POST', `/job-orders/${pullOut.id}/transitions`, {
    to: 'RESOLVED', accountNumber: 'ACC-DEMO-1002', completedAt: new Date(Date.now() + 60_000), expectedDispatchId: dispatchedPullOut.openDispatchId,
  }, dispatch);
  // For the technician's Today screen: still open, so it's on the to-do list with the Call button.
  const visit = await call('POST', '/job-orders', { type: 'VISIT', customerId: jos[1].jo.customerId, dispatchRemarks: 'Slow connection in the evenings' }, dispatch);
  await call('POST', `/job-orders/${visit.id}/transitions`, { to: 'DISPATCHED', crewId: crew.id }, dispatch);
  if (dispatchFixture) {
    await call('POST', '/crews', { name: 'Crew Bravo', leaderId: ids['tech-next'], memberIds: [ids['tech-next-member']], driverId: ids['tech-driver'] }, dispatch);
    const order = await call('POST', '/job-orders', { type: 'VISIT', customerId: jos[1].jo.customerId, dispatchRemarks: 'Crew handoff fixture' }, dispatch);
    // The dispatch form records whole minutes. Let the test use today even just after midnight.
    const fixtureDb = new pg.Client({ connectionString: DB });
    await fixtureDb.connect();
    try {
      await fixtureDb.query("UPDATE job_orders SET jo_at = date_trunc('minute', jo_at) WHERE id = $1", [order.id]);
    } finally {
      await fixtureDb.end();
    }
  }
  // For the technician's Tools screen.
  await call('POST', '/tools', { name: 'Fiber cleaver' }, t);
  // For instant installs on New job order: a plan without KYC and a sales source.
  await call('POST', '/plans', { family: 'Fiber', name: 'Fiber 100' }, admin);
  await call('POST', '/sales-sources', { name: 'Walk-in' }, admin);
  console.log(
    `Seeded usages: ${jos[0].name} (${jos[0].serialNo}) and ${jos[1].name} (${jos[1].serialNo}) are installed; ${jos[2].name}'s usage is reversed. ${jos[1].name} has a resolved modem pull-out and a dispatched visit; one tool; one plan and sales source.`,
  );
}
