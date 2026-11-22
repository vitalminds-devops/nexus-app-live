import type { INestApplication } from '@nestjs/common';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { REPORT_TYPES } from '../src/reports/definitions.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';

const RANGE = { from: '2026-11-01', to: '2026-11-30' };

describe('dashboards, reports, targets (Phase 7)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let support: string;
  let agent: { id: string; auth: string };
  let bc: string;
  let dispatcher: string;
  let inventory: string;
  let adminB: string;
  let tenantA: string;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());
  const post = (auth: string, url: string, body: object) => http().post(url).set('Authorization', auth).send(body);
  const get = (auth: string, url: string) => http().get(url).set('Authorization', auth);
  const qs = (o: Record<string, string>) => new URLSearchParams(o).toString();

  /** Waits for the in-process worker (polls every 2 s) to finish a job. */
  async function finished(auth: string, id: string) {
    for (let i = 0; i < 100; i++) {
      const job = (await get(auth, `/reports/${id}`).expect(200)).body;
      if (job.status === 'DONE' || job.status === 'FAILED') return job;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`report ${id} did not finish`);
  }

  beforeEach(async () => {
    await resetDb(prisma);
    const root = await createSuperAdmin(prisma);
    tenantA = (await createTenant(prisma, root.id)).id;
    const tenantB = (await createTenant(prisma, root.id)).id;
    const adminUser = await createUser(prisma, { tenantId: tenantA, role: 'ADMIN' });
    admin = await bearer(app, adminUser);
    support = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_SUPPORT' }));
    const agentUser = await createUser(prisma, { tenantId: tenantA, role: 'SALES_AGENT' });
    agent = { id: agentUser.id, auth: await bearer(app, agentUser) };
    bc = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'BC_OFFICER' }));
    dispatcher = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'DISPATCH' }));
    inventory = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'INVENTORY_STAFF' }));
    adminB = await bearer(app, await createUser(prisma, { tenantId: tenantB, role: 'ADMIN' }));

    // Sales data written directly: the pipeline itself is covered by the sales and dispatch suites.
    const audit = { tenantId: tenantA, createdById: adminUser.id, updatedById: adminUser.id };
    const plan = await prisma.plan.create({ data: { ...audit, family: 'Fiber', name: 'Fiber 100', points: 5 } });
    const customer = await prisma.customer.create({ data: { ...audit, status: 'ACTIVE', firstName: 'Sam', lastName: 'Ple' } });
    const jo = (n: number, data: object) =>
      prisma.jobOrder.create({
        data: { ...audit, customerId: customer.id, joNumber: `ACT-${n}`, type: 'ACTIVATION', source: 'INTERNAL', joAt: new Date('2026-11-10T02:00:00Z'), planId: plan.id, status: 'FOR_VERIFICATION', ...data },
      });
    await jo(1, { agentId: agentUser.id, closedDealAt: new Date('2026-11-10T02:00:00Z'), status: 'ACTIVATED', activatedAt: new Date('2026-11-20T02:00:00Z') });
    await jo(2, { agentId: adminUser.id, closedDealAt: new Date('2026-11-15T02:00:00Z') });
    // 01:00 on Dec 1 in Manila: outside November although it is Nov 30 in UTC.
    await jo(3, { agentId: agentUser.id, closedDealAt: new Date('2026-11-30T17:00:00Z') });
  });

  describe('activation targets', () => {
    it('are rows per month, plan family and source; support creates, only admins change', async () => {
      const body = { month: '2026-11', planFamily: 'fiber', source: 'INTERNAL', target: 10 };
      const t = (await post(support, '/activation-targets', body).expect(201)).body;
      expect(t.planFamily).toBe('Fiber');
      await post(support, '/activation-targets', body).expect(409);
      await post(support, '/activation-targets', { ...body, planFamily: 'Wireless' }).expect(400);
      await post(support, '/activation-targets', { ...body, month: '2026-13' }).expect(400);
      await http().patch(`/activation-targets/${t.id}`).set('Authorization', support).send({ target: 12 }).expect(403);
      await http().patch(`/activation-targets/${t.id}`).set('Authorization', admin).send({ target: 12 }).expect(200);
      expect((await get(agent.auth, '/activation-targets?year=2026').expect(200)).body).toHaveLength(1);
      expect((await get(adminB, '/activation-targets?year=2026').expect(200)).body).toEqual([]);
    });
  });

  describe('dashboards', () => {
    it('sales: tenant timezone days, points, targets; agents see only their own deals', async () => {
      await post(admin, '/activation-targets', { month: '2026-11', planFamily: 'Fiber', source: 'INTERNAL', target: 10 }).expect(201);
      const d = (await get(admin, `/dashboards/sales?${qs(RANGE)}`).expect(200)).body;
      expect(d.totals).toEqual({ closeDeals: 2, activations: 1, points: 5 });
      expect(d.targets).toEqual([expect.objectContaining({ month: '2026-11', plan_family: 'Fiber', target: 10, activations: 1, variance: -9 })]);
      expect(d.daily).toEqual([
        { day: '2026-11-10', closeDeals: 1, activations: 0 },
        { day: '2026-11-15', closeDeals: 1, activations: 0 },
        { day: '2026-11-20', closeDeals: 0, activations: 1 },
      ]);

      const own = (await get(agent.auth, `/dashboards/sales?${qs(RANGE)}`).expect(200)).body;
      expect(own.totals).toEqual({ closeDeals: 1, activations: 1, points: 5 });
      expect(own.targets).toEqual([]);
      expect(own.byAgent.map((a: { agentId: string }) => a.agentId)).toEqual([agent.id]);

      await get(inventory, `/dashboards/sales?${qs(RANGE)}`).expect(403);
      expect((await get(adminB, `/dashboards/sales?${qs(RANGE)}`).expect(200)).body.totals.closeDeals).toBe(0);
      await get(admin, '/dashboards/sales?from=2026-11-30&to=2026-11-01').expect(400);
    });

    it('dispatch and business center answer for their roles; collections only for collections roles', async () => {
      const disp = (await get(dispatcher, `/dashboards/dispatch?${qs(RANGE)}`).expect(200)).body;
      expect(disp).toMatchObject({ backlog: [], perDay: [], results: [], byCrew: [] });
      expect((await get(bc, `/dashboards/business-center?${qs(RANGE)}`).expect(200)).body.collections).toEqual([]);
      expect((await get(dispatcher, `/dashboards/business-center?${qs(RANGE)}`).expect(200)).body.collections).toBeNull();
      await get(inventory, `/dashboards/business-center?${qs(RANGE)}`).expect(403);
    });
  });

  describe('reports', () => {
    it('every report type builds a workbook', async () => {
      const ids = await Promise.all(REPORT_TYPES.map(async (type) => (await post(admin, '/reports', { type, ...RANGE }).expect(202)).body.id as string));
      for (const id of ids) {
        const job = await finished(admin, id);
        expect({ type: job.type, status: job.status, error: job.error }).toEqual({ type: job.type, status: 'DONE', error: null });
      }
    }, 60_000);

    it('apply the range in the tenant timezone, narrow to own deals, and download as xlsx', async () => {
      const read = async (auth: string, type: string) => {
        const job = await finished(auth, (await post(auth, '/reports', { type, ...RANGE }).expect(202)).body.id);
        const res = await get(auth, `/reports/${job.id}/file`).buffer(true).parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        });
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toMatch(/spreadsheetml/);
        const book = new ExcelJS.Workbook();
        await book.xlsx.load(res.body as unknown as ExcelJS.Buffer);
        const sheet = book.worksheets[0];
        return { job, header: sheet.getRow(1).values, rows: sheet.rowCount - 1, sheet };
      };
      const all = await read(admin, 'sales');
      expect(all.rows).toBe(2);
      expect(all.header).toContain('JO number');
      expect((await read(agent.auth, 'sales')).rows).toBe(1);

      await get(support, `/reports/${all.job.id}`).expect(404);
      await get(support, `/reports/${all.job.id}/file`).expect(404);
    }, 60_000);

    it('check the module behind each report, including tenant restrictions, and the range', async () => {
      const types = (await get(agent.auth, '/reports/types').expect(200)).body.map((t: { type: string }) => t.type);
      expect(types).toEqual(['job_orders', 'sales', 'sales_agent_performance']);
      await post(agent.auth, '/reports', { type: 'activation_targets', ...RANGE }).expect(403);
      await post(agent.auth, '/reports', { type: 'payments', ...RANGE }).expect(403);

      await post(admin, '/reports', { type: 'sales' }).expect(400);
      await post(admin, '/reports', { type: 'sales', from: '2026-11-30', to: '2026-11-01' }).expect(400);
      await post(admin, '/reports', { type: 'sales', from: '2025-01-01', to: '2026-11-30' }).expect(400);
      await post(admin, '/reports', { type: 'nope', ...RANGE }).expect(400);
      await post(admin, '/reports', { type: 'stock_balances' }).expect(202);

      expect((await get(bc, '/reports/types').expect(200)).body.map((t: { type: string }) => t.type)).toContain('payments');
      await http().put('/role-restrictions').set('Authorization', admin).send({ role: 'BC_OFFICER', module: 'COLLECTIONS', restricted: true }).expect(200);
      expect((await get(bc, '/reports/types').expect(200)).body.map((t: { type: string }) => t.type)).not.toContain('payments');
      // The web shell reads the same restriction (and the tenant's branding) from /auth/me.
      expect((await get(bc, '/auth/me').expect(200)).body).toMatchObject({
        restrictedModules: ['COLLECTIONS'],
        tenant: { id: tenantA, timezone: 'Asia/Manila' },
      });
      await post(bc, '/reports', { type: 'payments', ...RANGE }).expect(403);
    });
  });
});
