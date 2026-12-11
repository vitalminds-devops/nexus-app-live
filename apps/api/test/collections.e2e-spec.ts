import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
const DAY = '2026-11-20';
// 10:00 in Manila (UTC+8), the tenant default timezone.
const AT = '2026-11-20T02:00:00Z';
const IBAS_CSV = 'AcctNo,Receipt No,Cash,Subscriber Name\n1001,OR-9,"1,000.00",Cruz\n1002,OR-10,100.50,Reyes\n';

describe('collections (Phase 6)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let rootAuth: string;
  let tenantA: string;
  let tenantB: string;
  let admin: string;
  let bc: { id: string; auth: string };
  let support: string;
  let adminB: string;
  let customer: string;
  let opt: Record<'cash' | 'check' | 'bank' | 'ibas', string>;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());
  const post = (auth: string, url: string, body: object = {}) => http().post(url).set('Authorization', auth).send(body);
  const get = (auth: string, url: string) => http().get(url).set('Authorization', auth);
  const option = async (body: object) => (await post(admin, '/log-options', body).expect(201)).body.id as string;
  const pay = (auth: string, body: object = {}) =>
    post(auth, '/payments', { customerId: customer, collectedAt: AT, orNumber: `OR-${Math.random()}`, amount: '1120.00', paymentTypeId: opt.cash, ...body });
  const importCsv = (auth: string, csv: string, collectedOn = DAY, name = 'trail.csv') =>
    http().post('/ibas-imports').set('Authorization', auth).field('collectedOn', collectedOn).attach('file', Buffer.from(csv), name);
  const day = async (auth = admin) => (await get(auth, `/collection-days/${DAY}`).expect(200)).body;

  beforeEach(async () => {
    await resetDb(prisma);
    const root = await createSuperAdmin(prisma);
    rootAuth = await bearer(app, root);
    tenantA = (await createTenant(prisma, root.id)).id;
    tenantB = (await createTenant(prisma, root.id)).id;
    admin = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'ADMIN' }));
    const bcUser = await createUser(prisma, { tenantId: tenantA, role: 'BC_OFFICER' });
    bc = { id: bcUser.id, auth: await bearer(app, bcUser) };
    support = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_SUPPORT' }));
    adminB = await bearer(app, await createUser(prisma, { tenantId: tenantB, role: 'ADMIN' }));
    customer = (await post(admin, '/customers', { firstName: 'Pay', lastName: 'Er', status: 'ACTIVE' }).expect(201)).body.id;
    opt = {
      cash: await option({ kind: 'PAYMENT_TYPE', name: 'Cash' }),
      check: await option({ kind: 'PAYMENT_TYPE', name: 'Check', requiresBank: true }),
      bank: await option({ kind: 'BANK', name: 'BDO' }),
      ibas: await option({ kind: 'IBAS_CODE', name: '191' }),
    };
  });

  describe('payments', () => {
    it('uses Collections permissions for payment options and scopes platform reads to the selected tenant', async () => {
      await option({ kind: 'CHANNEL', name: 'Phone' });
      await http().put('/role-restrictions').set('Authorization', admin)
        .send({ role: 'BC_OFFICER', module: 'BUSINESS_CENTER', restricted: true }).expect(200);
      await get(bc.auth, '/log-options').expect(403);
      const options = (await get(bc.auth, `/payments/options?tenantId=${tenantB}`).expect(200)).body;
      expect(options).toHaveLength(4);
      expect(options).toContainEqual({ id: opt.check, kind: 'PAYMENT_TYPE', name: 'Check', requiresBank: true });
      await get(support, '/payments/options').expect(403);
      await get(rootAuth, '/payments/options').expect(400);
      expect((await get(rootAuth, `/payments/options?tenantId=${tenantB}`).expect(200)).body).toEqual([]);

      await pay(bc.auth).expect(201);
      expect((await get(rootAuth, `/payments?tenantId=${tenantA}`).expect(200)).body).toHaveLength(1);
      expect((await get(rootAuth, `/payments?tenantId=${tenantB}`).expect(200)).body).toEqual([]);
      expect((await get(adminB, `/payments?tenantId=${tenantA}`).expect(200)).body).toEqual([]);
      expect((await get(rootAuth, `/customers?tenantId=${tenantA}`).expect(200)).body).toHaveLength(1);
      expect((await get(rootAuth, `/customers?tenantId=${tenantB}`).expect(200)).body).toEqual([]);
      expect((await get(adminB, `/customers?tenantId=${tenantA}`).expect(200)).body).toEqual([]);
    });

    it('take the collector from the session, compute the net, and validate type, bank, EWT and OR number', async () => {
      // The collector is never taken from the body (CRM D9).
      await pay(bc.auth, { collectorId: bc.id }).expect(400);
      const p = (await pay(bc.auth, { orNumber: 'OR-1', ewtRate: 2, ibasCodeId: opt.ibas }).expect(201)).body;
      expect(p.collectorId).toBe(bc.id);
      expect(Number(p.netAmount)).toBe(1100);

      await pay(bc.auth, { orNumber: 'or-1' }).expect(409);
      await pay(bc.auth, { paymentTypeId: opt.check }).expect(400);
      await pay(bc.auth, { paymentTypeId: opt.check, bankId: opt.bank }).expect(201);
      await pay(bc.auth, { paymentTypeId: opt.bank }).expect(400);
      await pay(bc.auth, { ewtRate: 5 }).expect(400);
      await pay(bc.auth, { amount: '0.00' }).expect(400);
      await pay(bc.auth, { amount: '12.345' }).expect(400);
      await pay(support).expect(403);
      await pay(adminB).expect(400);
      expect((await get(adminB, '/payments').expect(200)).body).toEqual([]);
    });

    it('edits keep the collector; only admins delete (soft), which frees the OR number', async () => {
      const id = (await pay(bc.auth, { orNumber: 'OR-2' }).expect(201)).body.id;
      const edited = (await http().patch(`/payments/${id}`).set('Authorization', admin).send({ amount: '560.00', ewtRate: 7 }).expect(200)).body;
      expect(edited.collectorId).toBe(bc.id);
      expect(Number(edited.netAmount)).toBe(525);

      await http().delete(`/payments/${id}`).set('Authorization', bc.auth).expect(403);
      await http().delete(`/payments/${id}`).set('Authorization', admin).expect(204);
      expect(await prisma.payment.count({ where: { id, deletedAt: { not: null } } })).toBe(1);
      await pay(bc.auth, { orNumber: 'OR-2' }).expect(201);
    });
  });

  describe('IBAS import', () => {
    it('is CSV only, all or nothing, and a re-import adds nothing', async () => {
      const first = (await importCsv(bc.auth, IBAS_CSV).expect(201)).body;
      expect(first).toMatchObject({ rowCount: 2, skippedCount: 0 });
      const again = (await importCsv(bc.auth, IBAS_CSV).expect(201)).body;
      expect(again).toMatchObject({ rowCount: 0, skippedCount: 2 });

      await importCsv(bc.auth, 'Cash\n10\nabc\n').expect(400);
      await importCsv(bc.auth, 'AcctNo\n1\n').expect(400);
      await http().post('/ibas-imports').set('Authorization', bc.auth).field('collectedOn', DAY).attach('file', PNG, 'a.png').expect(400);
      expect(await prisma.ibasAuditRow.count()).toBe(2);

      const rows = (await get(bc.auth, `/ibas-rows?collectedOn=${DAY}`).expect(200)).body;
      expect(rows.map((r: { receiptNumber: string }) => r.receiptNumber).sort()).toEqual(['OR-10', 'OR-9']);
      expect((await get(adminB, `/ibas-rows?collectedOn=${DAY}`).expect(200)).body).toEqual([]);
      expect((await get(rootAuth, `/ibas-rows?collectedOn=${DAY}&tenantId=${tenantB}`).expect(200)).body).toEqual([]);
      expect((await get(rootAuth, `/ibas-rows?collectedOn=${DAY}&tenantId=${tenantA}`).expect(200)).body).toHaveLength(2);
      const file = await get(bc.auth, `/ibas-imports/${first.id}/file`).expect(200);
      expect(file.headers['content-type']).toMatch(/text\/csv/);
      await get(adminB, `/ibas-imports/${first.id}/file`).expect(404);
    });
  });

  describe('daily reconciliation', () => {
    it('shows the three totals', async () => {
      await pay(bc.auth, { ewtRate: 2 }).expect(201);
      await pay(bc.auth, { collectedAt: '2026-11-20T17:00:00Z' }).expect(201); // 01:00 on the 21st in Manila
      await importCsv(bc.auth, IBAS_CSV).expect(201);
      await http().put(`/collection-days/${DAY}`).set('Authorization', bc.auth).send({ manualTotal: '1100.00', notes: 'ok' }).expect(200);
      const d = await day();
      expect([Number(d.systemTotal), Number(d.ibasTotal)]).toEqual([1100, 1100.5]);
      expect(d).toMatchObject({ matchesSystem: true, matchesIbas: false, summary: { notes: 'ok' } });
    });

    it('verify then approve by someone else; approved days are locked until an admin reopens them', async () => {
      await post(bc.auth, `/collection-days/${DAY}/verify`).expect(404);
      await http().put(`/collection-days/${DAY}`).set('Authorization', bc.auth).send({ manualTotal: '0' }).expect(200);
      await post(admin, `/collection-days/${DAY}/approve`).expect(409);
      await post(bc.auth, `/collection-days/${DAY}/verify`).expect(200);
      await post(bc.auth, `/collection-days/${DAY}/verify`).expect(409);
      await post(bc.auth, `/collection-days/${DAY}/approve`).expect(403);
      await post(support, `/collection-days/${DAY}/approve`).expect(403);
      expect((await post(admin, `/collection-days/${DAY}/approve`).expect(200)).body.summary.approvedAt).toBeTruthy();

      await pay(bc.auth).expect(409);
      await importCsv(bc.auth, IBAS_CSV).expect(409);
      await http().put(`/collection-days/${DAY}`).set('Authorization', bc.auth).send({ notes: 'late' }).expect(409);
      await http().post(`/collection-days/${DAY}/files`).set('Authorization', bc.auth).attach('file', PNG, 'slip.png').expect(409);

      await post(bc.auth, `/collection-days/${DAY}/reopen`).expect(403);
      const reopened = (await post(admin, `/collection-days/${DAY}/reopen`).expect(200)).body.summary;
      expect(reopened).toMatchObject({ verifiedAt: null, approvedAt: null });
      expect(await prisma.auditLog.count({ where: { action: 'collections.reopen' } })).toBe(1);
      await pay(bc.auth).expect(201);
    });

    it('a change to a verified day clears the verification', async () => {
      await http().put(`/collection-days/${DAY}`).set('Authorization', bc.auth).send({ manualTotal: '0' }).expect(200);
      await post(bc.auth, `/collection-days/${DAY}/verify`).expect(200);
      const payment = (await pay(admin).expect(201)).body;
      expect((await day()).summary.verifiedAt).toBeNull();

      await post(bc.auth, `/collection-days/${DAY}/verify`).expect(200);
      await http().patch(`/payments/${payment.id}`).set('Authorization', admin).send({ amount: '100.00' }).expect(200);
      expect((await day()).summary.verifiedAt).toBeNull();

      await post(bc.auth, `/collection-days/${DAY}/verify`).expect(200);
      const file = (await http().post(`/collection-days/${DAY}/files`).set('Authorization', bc.auth).attach('file', PNG, 'slip.png').expect(201)).body;
      const d = await day();
      expect(d.summary.verifiedAt).toBeNull();
      expect(d.files.map((f: { id: string }) => f.id)).toEqual([file.id]);
      await get(bc.auth, `/collection-days/${DAY}/files/${file.id}`).expect(200);
      await get(adminB, `/collection-days/${DAY}/files/${file.id}`).expect(404);
    });
  });
});
