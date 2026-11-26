import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';

describe('PSGC locations and addresses', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantId: string;
  let root: string;
  let agent: string;
  // A real barangay → city → province chain from the seeded table, and an unrelated province and barangay.
  let chain: { provinceCode: string; cityCode: string; barangayCode: string };
  let otherProvince: string;
  let otherBarangay: string;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    const barangay = await prisma.psgcLocation.findFirstOrThrow({ where: { level: 'BARANGAY' }, include: { parent: true } });
    chain = { provinceCode: barangay.parent!.parentCode!, cityCode: barangay.parentCode!, barangayCode: barangay.code };
    otherProvince = (await prisma.psgcLocation.findFirstOrThrow({ where: { level: 'PROVINCE', code: { not: chain.provinceCode } } })).code;
    otherBarangay = (await prisma.psgcLocation.findFirstOrThrow({ where: { level: 'BARANGAY', parentCode: { not: chain.cityCode } } })).code;
  });
  afterAll(() => app.close());

  beforeEach(async () => {
    await resetDb(prisma);
    const admin = await createSuperAdmin(prisma);
    root = await bearer(app, admin);
    tenantId = (await createTenant(prisma, admin.id)).id;
    agent = await bearer(app, await createUser(prisma, { tenantId, role: 'SALES_AGENT' }));
  });

  const http = () => request(app.getHttpServer());
  const post = (auth: string, url: string, body: object) => http().post(url).set('Authorization', auth).send(body);
  const customer = (address: object) => post(agent, '/customers', { firstName: 'Ana', lastName: 'Cruz', ...address });

  it('seeds every level, with Metro Manila as a province', async () => {
    const counts = await prisma.psgcLocation.groupBy({ by: ['level'], _count: true });
    expect(Object.fromEntries(counts.map((c) => [c.level, c._count]))).toMatchObject({ PROVINCE: expect.any(Number), CITY: expect.any(Number), BARANGAY: expect.any(Number) });
    expect(await prisma.psgcLocation.count({ where: { level: { not: 'PROVINCE' }, parentCode: null } })).toBe(0);
    const ncr = await prisma.psgcLocation.findUniqueOrThrow({ where: { code: '1300000000' } });
    expect(ncr).toMatchObject({ name: 'Metro Manila', level: 'PROVINCE' });
    // The source double-encoded ñ (fixed by 20261122060000_psgc_fix_enye).
    expect(await prisma.psgcLocation.count({ where: { name: { contains: 'Ã' } } })).toBe(0);
    expect(await prisma.psgcLocation.count({ where: { name: 'City of Parañaque' } })).toBe(1);
  });

  it('lists provinces, then the children of a code', async () => {
    const provinces = (await http().get('/locations').set('Authorization', agent).expect(200)).body;
    expect(provinces.map((p: { code: string }) => p.code)).toContain(chain.provinceCode);
    const cities = (await http().get(`/locations?parent=${chain.provinceCode}`).set('Authorization', agent).expect(200)).body;
    expect(cities.map((c: { code: string }) => c.code)).toContain(chain.cityCode);
    await http().get('/locations?parent=abc').set('Authorization', agent).expect(400);
  });

  it('stores codes with their names and rejects a broken chain', async () => {
    const c = (await customer({ ...chain, street: '1 Rizal St' }).expect(201)).body;
    const name = async (code: string) => (await prisma.psgcLocation.findUniqueOrThrow({ where: { code } })).name;
    expect(c).toMatchObject({
      ...chain,
      province: await name(chain.provinceCode),
      city: await name(chain.cityCode),
      barangay: await name(chain.barangayCode),
      street: '1 Rizal St',
    });

    await customer({ ...chain, barangayCode: otherBarangay }).expect(400);
    await customer({ provinceCode: chain.provinceCode, barangayCode: chain.barangayCode }).expect(400);
    await customer({ provinceCode: chain.cityCode }).expect(400);

    // Clearing the province clears the levels below it.
    const cleared = (await http().patch(`/customers/${c.id}`).set('Authorization', root).send({ provinceCode: null }).expect(200)).body;
    expect(cleared).toMatchObject({ provinceCode: null, cityCode: null, barangayCode: null, province: null, city: null, barangay: null, street: '1 Rizal St' });
  });

  it('keeps addresses inside the tenant service area', async () => {
    await http().patch(`/tenants/${tenantId}`).set('Authorization', root).send({ serviceArea: ['0000000000'] }).expect(400);
    await http().patch(`/tenants/${tenantId}`).set('Authorization', root).send({ serviceArea: [otherProvince] }).expect(200);

    const provinces = (await http().get('/locations').set('Authorization', agent).expect(200)).body;
    expect(provinces.map((p: { code: string }) => p.code)).toEqual([otherProvince]);
    await customer(chain).expect(400);

    // Editing the service area itself needs every province.
    const all = (await http().get('/locations?all=true').set('Authorization', agent).expect(200)).body;
    expect(all.map((p: { code: string }) => p.code)).toContain(chain.provinceCode);
  });

  it("copies the customer's address to a close deal's job order", async () => {
    const admin = await bearer(app, await createUser(prisma, { tenantId, role: 'ADMIN' }));
    const plan = (await post(admin, '/plans', { family: 'Fiber', name: 'Fiber 100' }).expect(201)).body;
    const source = (await post(admin, '/sales-sources', { name: 'Walk-in' }).expect(201)).body;
    const c = (await customer(chain).expect(201)).body;
    const lead = (await post(agent, '/leads', { customerId: c.id, status: 'OPPORTUNITY' }).expect(201)).body;
    const closed = (
      await post(agent, `/leads/${lead.id}/close-deal`, { planId: plan.id, salesSourceId: source.id, installationType: 'New', closedDealAt: new Date().toISOString() }).expect(200)
    ).body;
    const jo = await prisma.jobOrder.findUniqueOrThrow({ where: { id: closed.jobOrder.id } });
    expect(jo).toMatchObject({ serviceProvinceCode: chain.provinceCode, serviceCityCode: chain.cityCode, serviceBarangayCode: chain.barangayCode, serviceCity: c.city });
  });
});
