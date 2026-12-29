import type { INestApplication } from '@nestjs/common';
import type { Role } from '@nexus/shared';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';

const base = { firstName: 'Maria', lastName: 'Santos', birthday: '1990-05-17', mobileNumber: '09171234567' };

describe('customer duplicate check (0007)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantA: string;
  let tenantB: string;
  let root: string;
  let agent: string;
  let otherAgent: string;
  let support: string;
  let admin: string;
  let adminB: string;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  const signedIn = async (tenantId: string, role: Role) => bearer(app, await createUser(prisma, { tenantId, role }));

  beforeEach(async () => {
    await resetDb(prisma);
    const superAdmin = await createSuperAdmin(prisma);
    root = await bearer(app, superAdmin);
    tenantA = (await createTenant(prisma, superAdmin.id)).id;
    tenantB = (await createTenant(prisma, superAdmin.id)).id;
    agent = await signedIn(tenantA, 'SALES_AGENT');
    otherAgent = await signedIn(tenantA, 'SALES_AGENT');
    support = await signedIn(tenantA, 'SALES_SUPPORT');
    admin = await signedIn(tenantA, 'ADMIN');
    adminB = await signedIn(tenantB, 'ADMIN');
  });

  const http = () => request(app.getHttpServer());
  const post = (auth: string, url: string, body: object) => http().post(url).set('Authorization', auth).send(body);
  const create = async (auth: string, body: object = base) => (await post(auth, '/customers', body).expect(201)).body as { id: string };
  const check = (auth: string, body: object) => post(auth, '/customers/duplicate-check', body);
  const matches = async (auth: string, body: object) => (await check(auth, body).expect(200)).body as { id: string }[];

  it('matches across name, mobile and birthday forms and returns only the limited fields', async () => {
    const c = await create(agent, { ...base, accountNumber: 'A-1' });
    const expected = [{ id: c.id, name: 'Maria Santos', accountNumber: 'A-1', status: 'PROSPECT', mobileLast4: '4567' }];
    expect(await matches(support, { ...base, firstName: 'MARÍA', mobileNumber: '+63 917 123 4567' })).toEqual(expected);
    expect(await matches(support, { ...base, lastName: ' santos. ', mobileNumber: '639171234567', birthday: '1990-05-17T00:00:00.000Z' })).toEqual(expected);
  });

  it('ignores spacing in the name and leaves the middle name out of the match (0007)', async () => {
    const c = await create(agent, { ...base, firstName: 'MA. TERESA', middleName: 'Reyes' });
    for (const firstName of ['MA TERESA', 'Ma.Teresa', 'MATERESA']) expect(await matches(support, { ...base, firstName })).toHaveLength(1);
    expect((await matches(support, { ...base, firstName: 'MA TERESA' }))[0].id).toBe(c.id);
    expect(await matches(support, { ...base, firstName: 'Ma Teresita' })).toEqual([]);
  });

  it('shows an agent a match created by someone else, without opening that customer to them', async () => {
    const c = await create(otherAgent);
    expect(await matches(agent, base)).toHaveLength(1);
    await http().get(`/customers/${c.id}`).set('Authorization', agent).expect(404);
  });

  it.each(['birthday', 'mobileNumber'])('returns no match when %s is missing', async (field) => {
    await create(agent);
    expect(await matches(agent, { ...base, [field]: undefined })).toEqual([]);
    expect(await matches(agent, { ...base, [field]: null })).toEqual([]);
  });

  it('does not match a stored customer that lacks a birthday or mobile', async () => {
    await create(agent, { ...base, birthday: undefined });
    await create(agent, { ...base, mobileNumber: undefined });
    expect(await matches(agent, base)).toEqual([]);
  });

  it('does not match a different name, mobile or birthday', async () => {
    await create(agent);
    expect(await matches(agent, { ...base, firstName: 'Mario' })).toEqual([]);
    expect(await matches(agent, { ...base, mobileNumber: '09171234568' })).toEqual([]);
    expect(await matches(agent, { ...base, birthday: '1990-05-18' })).toEqual([]);
  });

  it('stays within the tenant, whatever tenantId the client sends', async () => {
    await create(adminB);
    expect(await matches(agent, base)).toEqual([]);
    expect(await matches(agent, { ...base, tenantId: tenantB })).toEqual([]);
    expect(await matches(root, { ...base, tenantId: tenantA })).toEqual([]);
    expect(await matches(root, { ...base, tenantId: tenantB })).toHaveLength(1);
    await check(root, base).expect(400); // SUPER_ADMIN must name a tenant
  });

  it('leaves out soft-deleted customers and the customer being edited', async () => {
    const c = await create(agent);
    expect(await matches(admin, { ...base, excludeId: c.id })).toEqual([]);
    await prisma.customer.update({ where: { id: c.id }, data: { deletedAt: new Date() } });
    expect(await matches(agent, base)).toEqual([]);
  });

  it('returns at most five matches', async () => {
    for (let i = 0; i < 6; i++) await create(agent);
    expect(await matches(agent, base)).toHaveLength(5);
  });

  it('never writes', async () => {
    await create(agent);
    const before = await prisma.customer.findMany();
    await matches(agent, base);
    await matches(agent, { ...base, mobileNumber: '09999999999' });
    expect(await prisma.customer.findMany()).toEqual(before);
  });

  it('allows the roles that may create customers and leads, and denies the rest', async () => {
    for (const role of ['ADMIN', 'SALES_SUPPORT', 'SALES_AGENT', 'DISPATCH', 'BC_OFFICER'] as const) await check(await signedIn(tenantA, role), base).expect(200);
    for (const role of ['TECHNICIAN', 'INVENTORY_STAFF', 'VIEWER'] as const) await check(await signedIn(tenantA, role), base).expect(403);
    await http().post('/customers/duplicate-check').send(base).expect(401);
  });

  it('validates the body', async () => {
    await check(agent, { ...base, firstName: '' }).expect(400);
    await check(agent, { ...base, birthday: 'nope' }).expect(400);
    await check(agent, { ...base, excludeId: 'x' }).expect(400);
    await check(agent, { ...base, excludeId: null }).expect(400);
  });
});
