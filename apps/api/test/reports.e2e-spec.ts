import type { INestApplication } from '@nestjs/common';
import { StorageDisk } from '@nestjs/storage';
import ExcelJS from 'exceljs';
import { createHash } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import request from 'supertest';
import { vi } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ReportsWorker } from '../src/reports/reports.worker.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';
import { seedReportWorkbooks, workbookExpectations } from './report-workbook-fixture.js';

const RANGE = { from: '2026-11-01', to: '2026-11-30' };
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const FAILED_MESSAGE = 'The report failed; try again or contact an administrator';
type WorkbookType = keyof typeof workbookExpectations;
/** Reports of the state now: no dates in the request or the file name. */
const SNAPSHOTS: WorkbookType[] = ['stock_balances', 'inventory_summary'];

describe('dashboards, reports, targets (Phase 7)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let disk: StorageDisk;
  let admin: string;
  let adminId: string;
  let support: string;
  let agent: { id: string; auth: string };
  let bc: string;
  let dispatcher: string;
  let inventory: string;
  let viewer: string;
  let technician: string;
  let adminB: string;
  let adminBId: string;
  let tenantA: string;
  let tenantB: string;
  let platform: string;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    disk = app.get(StorageDisk);
  });
  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());
  const post = (auth: string, url: string, body: object) => http().post(url).set('Authorization', auth).send(body);
  const get = (auth: string, url: string) => http().get(url).set('Authorization', auth);
  const typesFor = async (auth: string) => (await get(auth, '/reports/types').expect(200)).body.map((t: { type: string }) => t.type) as string[];
  const restrict = (role: string, module: string) =>
    http().put('/role-restrictions').set('Authorization', admin).send({ role, module, restricted: true }).expect(200);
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

  async function queue(auth: string, type: WorkbookType, range: Partial<typeof RANGE> = RANGE) {
    return (await post(auth, '/reports', { type, ...range }).expect(202)).body.id as string;
  }

  async function download(auth: string, id: string) {
    return get(auth, `/reports/${id}/file`).buffer(true).parse((response, done) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => done(null, Buffer.concat(chunks)));
      response.on('error', (error: Error) => done(error, undefined));
    }).expect(200);
  }

  async function readWorkbook(auth: string, id: string, type: WorkbookType, expectedCount: number) {
    const job = await finished(auth, id);
    expect(job).toMatchObject({ type, status: 'DONE', error: null, rowCount: expectedCount, fileId: expect.any(String) });
    const response = await download(auth, id);
    expect(response.headers).toMatchObject({
      'content-type': XLSX_MIME, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store',
    });
    const attachment = response.headers['content-disposition'];
    if (SNAPSHOTS.includes(type)) {
      expect(attachment).toMatch(new RegExp(`^attachment; filename\\*=UTF-8''${type}-\\d{4}-\\d{2}-\\d{2}\\.xlsx$`));
    } else {
      expect(attachment).toBe(`attachment; filename*=UTF-8''${type}-${job.params.from}-${job.params.to}.xlsx`);
    }
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(response.body as unknown as ExcelJS.Buffer);
    const definition = workbookExpectations[type];
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual([definition.sheet]);
    const sheet = book.worksheets[0];
    expect(sheet.getRow(1).cellCount).toBe(definition.headers.split('|').length);
    const headers = definition.headers.split('|');
    const values = (row: number) => headers.map((_, i) => sheet.getCell(row, i + 1).value);
    expect(values(1)).toEqual(headers);
    expect(sheet.rowCount).toBe(expectedCount + 1);
    if (expectedCount && 'money' in definition) {
      for (const header of definition.money) expect(sheet.getCell(2, headers.indexOf(header) + 1).numFmt).toBe('#,##0.00');
    }
    return { job, rows: Array.from({ length: expectedCount }, (_, i) => values(i + 2)) };
  }

  async function seedBothTenants() {
    const foreignAgent = await createUser(prisma, { tenantId: tenantB, role: 'SALES_AGENT' });
    await seedReportWorkbooks(prisma, tenantA, adminId, agent.id, 'Local');
    await seedReportWorkbooks(prisma, tenantB, adminBId, foreignAgent.id, 'Foreign');
  }

  async function reportFiles() {
    const metadata = await prisma.file.findMany({ where: { tenantId: tenantA, ownerType: 'REPORT' }, orderBy: { id: 'asc' } });
    const { entries, cursor } = await disk.list({ prefix: `${tenantA}/` });
    expect(cursor).toBeUndefined();
    const objects = await Promise.all(entries.map(async ({ key }) => {
      const bytes = await buffer((await disk.get(key)).body);
      return [key, createHash('sha256').update(bytes).digest('hex')];
    }));
    return { metadata, objects };
  }

  async function expectFailedReport(id: string) {
    const job = await finished(admin, id);
    expect(job).toMatchObject({
      status: 'FAILED', error: FAILED_MESSAGE, fileId: null, rowCount: null, startedAt: expect.any(String), finishedAt: expect.any(String),
    });
    expect((await get(admin, `/reports/${id}`).expect(200)).body).toEqual(job);
    expect(await prisma.reportJob.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'FAILED', error: FAILED_MESSAGE, fileId: null, rowCount: null, finishedAt: new Date(job.finishedAt),
    });
    expect((await get(admin, `/reports/${id}/file`).expect(409)).body.message).toBe('The report is failed');
  }

  beforeEach(async () => {
    await resetDb(prisma);
    const root = await createSuperAdmin(prisma);
    tenantA = (await createTenant(prisma, root.id)).id;
    tenantB = (await createTenant(prisma, root.id)).id;
    const adminUser = await createUser(prisma, { tenantId: tenantA, role: 'ADMIN' });
    adminId = adminUser.id;
    admin = await bearer(app, adminUser);
    support = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_SUPPORT' }));
    const agentUser = await createUser(prisma, { tenantId: tenantA, role: 'SALES_AGENT' });
    agent = { id: agentUser.id, auth: await bearer(app, agentUser) };
    bc = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'BC_OFFICER' }));
    dispatcher = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'DISPATCH' }));
    inventory = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'INVENTORY_STAFF' }));
    viewer = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'VIEWER' }));
    technician = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'TECHNICIAN' }));
    const otherAdmin = await createUser(prisma, { tenantId: tenantB, role: 'ADMIN' });
    adminBId = otherAdmin.id;
    adminB = await bearer(app, otherAdmin);
    platform = await bearer(app, root);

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
      await post(support, '/activation-targets', { ...body, target: 2_147_483_648 }).expect(400);
      await post(agent.auth, '/activation-targets', body).expect(403);
      await http().patch(`/activation-targets/${t.id}`).set('Authorization', support).send({ target: 12 }).expect(403);
      await http().patch(`/activation-targets/${t.id}`).set('Authorization', adminB).send({ target: 12 }).expect(404);
      await http().patch(`/activation-targets/${t.id}`).set('Authorization', admin).send({ target: 12 }).expect(200);
      expect((await get(agent.auth, '/activation-targets?year=2026').expect(200)).body).toHaveLength(1);
      expect((await get(adminB, '/activation-targets?year=2026').expect(200)).body).toEqual([]);
    });
  });

  describe('dashboards', () => {
    it('sales: tenant timezone days, points, targets; agents see only their own deals', async () => {
      const salesDashboard = `/dashboards/sales?${qs(RANGE)}`;
      const target = (await post(admin, '/activation-targets', { month: '2026-11', planFamily: 'Fiber', source: 'INTERNAL', target: 10 }).expect(201)).body;
      const d = (await get(admin, salesDashboard).expect(200)).body;
      expect(d.totals).toEqual({ closeDeals: 2, activations: 1, points: 5 });
      expect(d.targets).toEqual([expect.objectContaining({ month: '2026-11', plan_family: 'Fiber', target: 10, activations: 1, variance: -9 })]);
      expect(d.daily).toEqual([
        { day: '2026-11-10', closeDeals: 1, activations: 0 },
        { day: '2026-11-15', closeDeals: 1, activations: 0 },
        { day: '2026-11-20', closeDeals: 0, activations: 1 },
      ]);

      const own = (await get(agent.auth, salesDashboard).expect(200)).body;
      expect(own.totals).toEqual({ closeDeals: 1, activations: 1, points: 5 });
      expect(own.targets).toEqual([]);
      expect(own.byAgent.map((a: { agentId: string }) => a.agentId)).toEqual([agent.id]);

      const plan = await prisma.plan.findFirstOrThrow({ where: { tenantId: tenantA, name: 'Fiber 100' } });
      await http().patch(`/plans/${plan.id}`).set('Authorization', admin).send({ points: 7 }).expect(200);
      await http().patch(`/activation-targets/${target.id}`).set('Authorization', admin).send({ target: 12 }).expect(200);
      expect((await get(admin, '/plans').expect(200)).body).toEqual([expect.objectContaining({ id: plan.id, points: 7 })]);
      expect((await get(admin, '/activation-targets?year=2026').expect(200)).body).toEqual([expect.objectContaining({ id: target.id, target: 12 })]);
      const updated = (await get(admin, salesDashboard).expect(200)).body;
      expect(updated.totals).toEqual({ closeDeals: 2, activations: 1, points: 7 });
      expect(updated.byPlanFamily).toEqual([{ planFamily: 'Fiber', closeDeals: 2, activations: 1, points: 7 }]);
      expect(updated.byAgent).toContainEqual(expect.objectContaining({ agentId: agent.id, closeDeals: 1, activations: 1, points: 7 }));
      expect(updated.targets).toEqual([expect.objectContaining({ month: '2026-11', plan_family: 'Fiber', source: 'INTERNAL', target: 12, activations: 1, variance: -11 })]);
      expect((await get(agent.auth, salesDashboard).expect(200)).body).toMatchObject({
        totals: { closeDeals: 1, activations: 1, points: 7 }, targets: [],
      });

      await get(inventory, `/dashboards/sales?${qs(RANGE)}`).expect(403);
      expect((await get(adminB, `/dashboards/sales?${qs(RANGE)}`).expect(200)).body.totals.closeDeals).toBe(0);
      await get(admin, '/dashboards/sales?from=2026-11-30&to=2026-11-01').expect(400);
      await get(admin, '/dashboards/sales?from=2026-02-30&to=2026-03-01').expect(400);
      await get(admin, '/dashboards/sales?from=2026-01-01&to=2027-01-02').expect(400);
      const boundary = { from: '2026-12-01', to: '2026-12-01', tenantId: tenantB };
      expect((await get(admin, `/dashboards/sales?${qs(boundary)}`).expect(200)).body.daily).toEqual([
        { day: '2026-12-01', closeDeals: 1, activations: 0 },
      ]);
      expect((await get(platform, `/dashboards/sales?${qs(boundary)}`).expect(200)).body.daily).toEqual([]);
    });

    it('counts Dispatch attempts by business date and keeps the current backlog independent of the range', async () => {
      const job = await prisma.jobOrder.findFirstOrThrow({ where: { tenantId: tenantA, joNumber: 'ACT-2' } });
      const activated = await prisma.jobOrder.findFirstOrThrow({ where: { tenantId: tenantA, joNumber: 'ACT-1' } });
      await prisma.jobOrder.update({ where: { id: job.id }, data: { status: 'FOR_DISPATCH' } });
      const stamp = { tenantId: tenantA, createdById: job.createdById, updatedById: job.updatedById };
      const crew = await prisma.crew.create({ data: { ...stamp, name: 'Boundary Crew' } });
      const attempt = {
        ...stamp, crewId: crew.id, dispatchDate: new Date('2026-12-01'), dispatchedAt: new Date('2026-11-30T17:00:00Z'),
      };
      await prisma.jobOrderDispatch.createMany({ data: [
        { ...attempt, jobOrderId: job.id },
        { ...attempt, jobOrderId: activated.id, statusAtEnd: 'ACTIVATED', endedAt: new Date('2026-11-30T18:00:00Z') },
      ] });
      const nov = (await get(dispatcher, `/dashboards/dispatch?${qs(RANGE)}`).expect(200)).body;
      expect(nov).toMatchObject({ backlog: [{ status: 'FOR_DISPATCH', count: 1 }], perDay: [], results: [], byCrew: [] });
      const dec = '/dashboards/dispatch?from=2026-12-01&to=2026-12-01';
      const december = (await get(dispatcher, dec).expect(200)).body;
      expect(december).toMatchObject({
        perDay: [{ day: '2026-12-01', dispatched: 2 }],
        byCrew: [{ crew: 'Boundary Crew', dispatched: 2, completed: 1 }],
      });
      expect(december.results).toHaveLength(2);
      expect(december.results).toEqual(expect.arrayContaining([{ result: 'OPEN', count: 1 }, { result: 'ACTIVATED', count: 1 }]));
      expect((await get(adminB, dec).expect(200)).body).toMatchObject({ backlog: [], perDay: [], results: [], byCrew: [] });
      await get(agent.auth, dec).expect(403);
    });

    it('counts tenant-local Business Center activity and applies Collections and Network restrictions', async () => {
      const job = await prisma.jobOrder.findFirstOrThrow({ where: { tenantId: tenantA } });
      const channelId = (await post(admin, '/log-options', { kind: 'CHANNEL', name: 'Call' }).expect(201)).body.id;
      const concernId = (await post(admin, '/log-options', { kind: 'CONCERN', name: 'Billing' }).expect(201)).body.id;
      const paymentTypeId = (await post(admin, '/log-options', { kind: 'PAYMENT_TYPE', name: 'Cash' }).expect(201)).body.id;
      await post(bc, '/communication-logs', {
        customerId: job.customerId, channelId, concernId, serviceType: 'AFTER_SALES', status: 'FOR_REQUEST', startedAt: '2026-11-30T17:00:00Z',
      }).expect(201);
      await post(bc, '/outages', { area: 'Test area', type: 'REPORTED', startedAt: '2026-11-29T12:00:00Z' }).expect(201);
      await post(bc, '/payments', {
        customerId: job.customerId, collectedAt: '2026-11-30T17:00:00Z', orNumber: 'REPORT-BOUNDARY', paymentTypeId, amount: '1120.00', ewtRate: 2,
      }).expect(201);

      const november = (await get(bc, `/dashboards/business-center?${qs(RANGE)}`).expect(200)).body;
      expect(november).toMatchObject({ communication: { byChannel: [] }, collections: [], openOutages: 1 });
      const december = '/dashboards/business-center?from=2026-12-01&to=2026-12-01';
      expect((await get(bc, december).expect(200)).body).toMatchObject({
        communication: { byChannel: [{ channel: 'Call', count: 1 }] }, collections: [{ day: '2026-12-01', net: '1100.00' }], openOutages: 1,
      });
      expect((await get(adminB, december).expect(200)).body).toMatchObject({ communication: { byChannel: [] }, collections: [], openOutages: 0 });
      expect((await get(dispatcher, december).expect(200)).body.collections).toBeNull();
      await get(inventory, december).expect(403);
      await http().put('/role-restrictions').set('Authorization', admin).send({ role: 'BC_OFFICER', module: 'NETWORK', restricted: true }).expect(200);
      await http().put('/role-restrictions').set('Authorization', admin).send({ role: 'BC_OFFICER', module: 'COLLECTIONS', restricted: true }).expect(200);
      expect((await get(bc, december).expect(200)).body).toMatchObject({ collections: null, openOutages: null });
    });
  });

  describe('reports', () => {
    it('downloads every workbook with the seeded business dates, rows, grouping and scope', async () => {
      await prisma.jobOrder.deleteMany({ where: { tenantId: tenantA } });
      await prisma.user.update({ where: { id: agent.id }, data: { firstName: 'Own', lastName: 'Agent' } });
      await prisma.user.update({ where: { id: adminId }, data: { firstName: 'Peer', lastName: 'Admin' } });
      await seedBothTenants();

      const types = Object.keys(workbookExpectations) as WorkbookType[];
      const allowed = (await get(admin, '/reports/types').expect(200)).body.map(({ type }: { type: string }) => type);
      expect(allowed.sort()).toEqual([...types].sort());

      const requests = await Promise.all(types.map(async (type) => {
        const dates = SNAPSHOTS.includes(type) ? {} : type === 'collection_days' ? { ...RANGE, to: '2026-11-02' } : RANGE;
        return { type, id: await queue(admin, type, dates) };
      }));
      for (const { type, id } of requests) {
        const expected = workbookExpectations[type].rows;
        const { rows } = await readWorkbook(admin, id, type, expected.length);
        expect(rows, type).toEqual(expected);
      }

      const ownExports = {
        job_orders: [workbookExpectations.job_orders.rows[0]],
        sales: [workbookExpectations.sales.rows[0], workbookExpectations.sales.rows[2]],
        sales_agent_performance: [workbookExpectations.sales_agent_performance.rows[0]],
      };
      const ownRequests = await Promise.all(Object.entries(ownExports).map(async ([key, expected]) => {
        const type = key as keyof typeof ownExports;
        return { type, expected, id: await queue(agent.auth, type) };
      }));
      for (const { type, expected, id } of ownRequests) {
        const { rows, job } = await readWorkbook(agent.auth, id, type, expected.length);
        expect(job.params.agentId).toBe(agent.id);
        expect(rows, type).toEqual(expected);
      }

      const first = { from: '2026-11-01', to: '2026-11-01' };
      const middle = { from: '2026-11-10', to: '2026-11-10' };
      const stockRange = { from: '2000-01-01', to: '2000-01-01' };
      const extra = await Promise.all([
        queue(admin, 'sales_agent_performance', first),
        queue(admin, 'sales_agent_performance', { ...RANGE, to: '2026-12-01' }),
        queue(admin, 'activation_targets', middle),
        queue(admin, 'stock_balances', stockRange),
      ]);
      expect((await readWorkbook(admin, extra[0], 'sales_agent_performance', 2)).rows).toEqual([
        ['2026-11', 'Own Agent', 1, 0, 0], ['2026-11', 'Peer Admin', 0, 1, 7],
      ]);
      expect((await readWorkbook(admin, extra[1], 'sales_agent_performance', 3)).rows).toEqual([
        ...workbookExpectations.sales_agent_performance.rows, ['2026-12', 'Own Agent', 1, 1, 5],
      ]);
      expect((await readWorkbook(admin, extra[2], 'activation_targets', 2)).rows).toEqual([
        ['2026-11', 'Fiber Export', 'INTERNAL', 10, 1, -9],
        ['2026-11', 'Fiber Export', 'EXTERNAL_CLIENT', 4, 0, -4],
      ]);
      const snapshot = await readWorkbook(admin, extra[3], 'stock_balances', workbookExpectations.stock_balances.rows.length);
      expect(snapshot.job.params).toEqual({});
      expect(snapshot.rows).toEqual(workbookExpectations.stock_balances.rows);
    }, 60_000);

    it('inventory_summary matches GET /stock/summary per tenant and follows the Warehouse module', async () => {
      await seedBothTenants();
      for (const [auth, tag] of [[inventory, 'Local'], [viewer, 'Local'], [adminB, 'Foreign']]) {
        const summary = (await get(auth, '/stock/summary').expect(200)).body as {
          code: string; description: string; kind: string;
          usable: Record<'warehouse' | 'crew' | 'other', number>; serials: Record<'installed' | 'defective' | 'pulledOut' | 'terminated', number>;
        }[];
        expect(summary.map((m) => m.code)).toEqual([`${tag}-FDC`, `${tag}-MODEM`]);
        const { rows } = await readWorkbook(auth, await queue(auth, 'inventory_summary', {}), 'inventory_summary', summary.length);
        expect(rows).toEqual(summary.map((m) => [
          m.code, m.description, m.kind, m.usable.warehouse, m.usable.crew, m.usable.other,
          m.serials.installed, m.serials.defective, m.serials.pulledOut, m.serials.terminated,
        ]));
      }

      for (const allowed of [admin, dispatcher, inventory, viewer]) expect(await typesFor(allowed)).toContain('inventory_summary');
      for (const denied of [support, agent.auth, bc]) expect(await typesFor(denied)).not.toContain('inventory_summary');
      for (const denied of [support, agent.auth, bc, technician]) {
        await post(denied, '/reports', { type: 'inventory_summary' }).expect(403);
      }
      await restrict('INVENTORY_STAFF', 'WAREHOUSE');
      expect(await typesFor(inventory)).not.toContain('inventory_summary');
      await post(inventory, '/reports', { type: 'inventory_summary' }).expect(403);
    }, 30_000);

    it('declaration exports follow the staff declarations screen: role, restriction, tenant, never a technician', async () => {
      await seedBothTenants();
      for (const type of ['tool_declarations', 'declaration_summary'] as const) {
        for (const allowed of [admin, dispatcher, inventory]) expect(await typesFor(allowed)).toContain(type);
        for (const denied of [viewer, support, agent.auth, bc]) expect(await typesFor(denied)).not.toContain(type);
        for (const denied of [viewer, support, agent.auth, bc, technician]) await post(denied, '/reports', { type, ...RANGE }).expect(403);
        await post(admin, '/reports', { type }).expect(400);

        const local = await readWorkbook(inventory, await queue(inventory, type), type, 2);
        expect(local.rows).toEqual(workbookExpectations[type].rows);
        const foreign = await readWorkbook(adminB, await queue(adminB, type), type, 2);
        expect(foreign.rows).toEqual(JSON.parse(JSON.stringify(workbookExpectations[type].rows).replaceAll('Local', 'Foreign')));
        await get(adminB, `/reports/${local.job.id}/file`).expect(404);
      }
      await restrict('INVENTORY_STAFF', 'TECHNICIAN_PORTAL');
      for (const type of ['tool_declarations', 'declaration_summary']) await post(inventory, '/reports', { type, ...RANGE }).expect(403);
    }, 30_000);

    it('downloads a header-only workbook when no surveys match', async () => {
      const order = await prisma.jobOrder.findFirstOrThrow({ where: { tenantId: tenantA, joNumber: 'ACT-1' } });
      await prisma.surveyCallLog.create({
        data: {
          tenantId: tenantA, customerId: order.customerId, jobOrderId: order.id, createdById: adminId,
          type: 'PIS', callStatus: 'CONTACTED', calledAt: new Date('2026-11-30T16:00:00Z'), ratings: [5, 4, 3, 2, 1, 2, 3, 4, 5],
        },
      });
      const job = await queue(admin, 'surveys');
      expect((await readWorkbook(admin, job, 'surveys', 0)).rows).toEqual([]);
    });

    it('persists a failed report and removes bytes from a rejected storage write', async () => {
      const controlId = await queue(admin, 'sales');
      await readWorkbook(admin, controlId, 'sales', 2);
      const control = await download(admin, controlId);
      const before = await reportFiles();
      const put = disk.put.bind(disk);
      let rejectedKey: string | undefined;
      const write = vi.spyOn(disk, 'put').mockImplementation(async (key, bytes, options) => {
        const saved = await put(key, bytes, options);
        if (!rejectedKey && key.startsWith(`${tenantA}/`)) {
          rejectedKey = key;
          throw new Error('Test failure after private write');
        }
        return saved;
      });
      try {
        const id = await queue(admin, 'sales');
        await expectFailedReport(id);
        expect(rejectedKey).toEqual(expect.stringMatching(new RegExp(`^${tenantA}/`)));
        expect(await reportFiles()).toEqual(before);
        expect(control.body.equals((await download(admin, controlId)).body)).toBe(true);
      } finally {
        write.mockRestore();
      }
    }, 20_000);

    it('rolls back report file metadata when publication fails', async () => {
      const controlId = await queue(admin, 'sales');
      await readWorkbook(admin, controlId, 'sales', 2);
      const control = await download(admin, controlId);
      const before = await reportFiles();
      const transact = prisma.$transaction.bind(prisma);
      let publishedInTransaction = false;
      const transaction = vi.spyOn(prisma, '$transaction').mockImplementationOnce((operation, options) =>
        transact(async (tx) => {
          await operation(tx);
          const published = await tx.reportJob.findFirstOrThrow({
            where: { tenantId: tenantA, id: { not: controlId }, status: 'DONE', fileId: { not: null } },
          });
          publishedInTransaction = (await tx.file.count({ where: { id: published.fileId!, ownerId: published.id } })) === 1;
          throw new Error('Test failure before report commit');
        }, options),
      );
      try {
        await expectFailedReport(await queue(admin, 'sales'));
        expect(publishedInTransaction).toBe(true);
        expect(await reportFiles()).toEqual(before);
        expect(control.body.equals((await download(admin, controlId)).body)).toBe(true);
      } finally {
        transaction.mockRestore();
      }
    }, 20_000);

    it('reclaims an abandoned report while leaving a fresh claim running', async () => {
      const worker = app.get(ReportsWorker);
      worker.onModuleDestroy();
      try {
        const abandoned = await queue(admin, 'sales');
        const active = await queue(admin, 'sales');
        const expiredAt = new Date(Date.now() - 20 * 60_000);
        const activeAt = new Date();
        await prisma.reportJob.update({ where: { id: abandoned }, data: { status: 'RUNNING', startedAt: expiredAt } });
        await prisma.reportJob.update({ where: { id: active }, data: { status: 'RUNNING', startedAt: activeAt } });

        await worker.tick();

        const recovered = await prisma.reportJob.findUniqueOrThrow({ where: { id: abandoned } });
        expect(recovered.status).toBe('DONE');
        expect(recovered.startedAt!.getTime()).toBeGreaterThan(expiredAt.getTime());
        expect((await readWorkbook(admin, abandoned, 'sales', 2)).rows.map((row) => row[1])).toEqual(['ACT-1', 'ACT-2']);
        expect(await prisma.reportJob.findUniqueOrThrow({ where: { id: active } })).toMatchObject({
          status: 'RUNNING', startedAt: activeAt, fileId: null, finishedAt: null,
        });
        expect(await prisma.file.count({ where: { tenantId: tenantA, ownerType: 'REPORT', ownerId: active } })).toBe(0);
      } finally {
        worker.onApplicationBootstrap();
      }
    });

    it('leaves a reclaimed report to its current worker when the first claim goes stale', async () => {
      const worker = app.get(ReportsWorker);
      worker.onModuleDestroy();
      const query = prisma.$queryRaw.bind(prisma);
      let spy: ReturnType<typeof vi.spyOn> | undefined;
      try {
        const id = await queue(admin, 'sales');
        const startedAt = new Date(Date.now() + 60_000);
        const before = await reportFiles();
        let reclaimed = false;
        spy = vi.spyOn(prisma, '$queryRaw').mockImplementation((sql, ...values) => {
          const result = query(sql, ...values);
          if (!Array.isArray(sql) || !sql.join('').includes("SET status = 'RUNNING'")) return result;
          return result.then(async (rows) => {
            if (Array.isArray(rows) && rows.some((row) => row.id === id)) {
              // Let another worker's claim take effect before the original claimant reads the job.
              await prisma.reportJob.update({ where: { id }, data: { startedAt } });
              reclaimed = true;
            }
            return rows;
          }) as typeof result;
        });
        await worker.tick();
        expect(reclaimed).toBe(true);
        expect(await prisma.reportJob.findUniqueOrThrow({ where: { id } })).toMatchObject({
          status: 'RUNNING', startedAt, fileId: null, rowCount: null, finishedAt: null,
        });
        expect(await reportFiles()).toEqual(before);
      } finally {
        spy?.mockRestore();
        worker.onApplicationBootstrap();
      }
    });

    it('preserves a report object when publication commits despite a lost acknowledgement', async () => {
      const worker = app.get(ReportsWorker);
      worker.onModuleDestroy();
      const transact = prisma.$transaction.bind(prisma);
      let announceCommit!: () => void;
      let releaseCommit!: () => void;
      let publication: Promise<void> | undefined;
      let tick: Promise<void> | undefined;
      const commitReady = new Promise<void>((resolve) => { announceCommit = resolve; });
      const mayCommit = new Promise<void>((resolve) => { releaseCommit = resolve; });
      const transaction = vi.spyOn(prisma, '$transaction').mockImplementationOnce((operation, options) => {
        // Let the transaction commit independently after the worker loses its acknowledgement.
        publication = transact(async (tx) => {
          await operation(tx);
          announceCommit();
          await mayCommit;
        }, options);
        return commitReady.then(() => { throw new Error('Test disconnect during report commit'); });
      });
      try {
        const id = await queue(admin, 'sales');
        tick = worker.tick();
        await vi.waitFor(async () => {
          const [waiting] = await prisma.$queryRaw<{ blocked: boolean }[]>`
            SELECT EXISTS (
              SELECT 1 FROM pg_stat_activity
              WHERE pid <> pg_backend_pid() AND query LIKE '%report_jobs%'
                AND cardinality(pg_blocking_pids(pid)) > 0
            ) AS blocked`;
          expect(waiting.blocked).toBe(true);
        }, { timeout: 5_000, interval: 50 });
        releaseCommit();
        await tick;
        await publication;
        await readWorkbook(admin, id, 'sales', 2);
      } finally {
        releaseCommit();
        await Promise.allSettled([tick, publication]);
        transaction.mockRestore();
        worker.onApplicationBootstrap();
      }
    }, 15_000);

    it('limits a completed download to the requester with current scope', async () => {
      const all = await readWorkbook(admin, await queue(admin, 'sales'), 'sales', 2);
      await get(support, `/reports/${all.job.id}`).expect(404);
      await get(support, `/reports/${all.job.id}/file`).expect(404);
      await get(adminB, `/reports/${all.job.id}`).expect(404);
      await get(adminB, `/reports/${all.job.id}/file`).expect(404);
      await http().get(`/reports/${all.job.id}`).expect(401);
      await http().get(`/reports/${all.job.id}/file`).expect(401);

      const userId = all.job.createdById as string;
      await prisma.user.update({ where: { id: userId }, data: { role: 'SALES_AGENT' } });
      await get(admin, `/reports/${all.job.id}/file`).expect(403);
    }, 60_000);

    it('lists only the requester’s jobs and filters the platform list by the selected tenant', async () => {
      const create = (auth: string, tenantId: string) => post(auth, '/reports', { type: 'sales', ...RANGE, tenantId }).expect(202);
      const [one, two, staff] = await Promise.all([
        create(platform, tenantA), create(platform, tenantB), create(admin, tenantB),
      ]);
      expect(staff.body.tenantId).toBe(tenantA);
      expect((await get(platform, `/reports?tenantId=${tenantA}`).expect(200)).body.map((job: { id: string }) => job.id)).toEqual([one.body.id]);
      expect((await get(platform, `/reports?tenantId=${tenantB}`).expect(200)).body.map((job: { id: string }) => job.id)).toEqual([two.body.id]);
      expect((await get(admin, `/reports?tenantId=${tenantB}`).expect(200)).body.map((job: { id: string }) => job.id)).toEqual([staff.body.id]);
      await get(adminB, '/reports').expect(200, []);
      await Promise.all([finished(platform, one.body.id), finished(platform, two.body.id), finished(admin, staff.body.id)]);
    });

    it('check the module behind each report, including tenant restrictions, and the range', async () => {
      const types = (await get(agent.auth, '/reports/types').expect(200)).body.map((t: { type: string }) => t.type);
      expect(types).toEqual(['job_orders', 'sales', 'sales_agent_performance']);
      await post(agent.auth, '/reports', { type: 'activation_targets', ...RANGE }).expect(403);
      await post(agent.auth, '/reports', { type: 'payments', ...RANGE }).expect(403);

      await post(admin, '/reports', { type: 'sales' }).expect(400);
      await post(admin, '/reports', { type: 'sales', from: '2026-11-30', to: '2026-11-01' }).expect(400);
      await post(admin, '/reports', { type: 'sales', from: '2026-02-30', to: '2026-03-01' }).expect(400);
      await post(admin, '/reports', { type: 'sales', from: '2025-01-01', to: '2026-11-30' }).expect(400);
      await post(admin, '/reports', { type: 'nope', ...RANGE }).expect(400);
      const snapshot = await queue(admin, 'stock_balances', {});
      expect((await finished(admin, snapshot)).status).toBe('DONE');

      expect((await get(bc, '/reports/types').expect(200)).body.map((t: { type: string }) => t.type)).toContain('payments');
      const payments = await queue(bc, 'payments');
      await readWorkbook(bc, payments, 'payments', 0);
      await http().put('/role-restrictions').set('Authorization', admin).send({ role: 'BC_OFFICER', module: 'COLLECTIONS', restricted: true }).expect(200);
      expect((await get(bc, '/reports/types').expect(200)).body.map((t: { type: string }) => t.type)).not.toContain('payments');
      // The web shell reads the same restriction (and the tenant's branding) from /auth/me.
      expect((await get(bc, '/auth/me').expect(200)).body).toMatchObject({
        restrictedModules: ['COLLECTIONS'],
        tenant: { id: tenantA, timezone: 'Asia/Manila' },
      });
      await post(bc, '/reports', { type: 'payments', ...RANGE }).expect(403);
      await get(bc, `/reports/${payments}/file`).expect(403);
      await http().put('/role-restrictions').set('Authorization', admin).send({ role: 'BC_OFFICER', module: 'COLLECTIONS', restricted: false }).expect(200);
      await download(bc, payments);
    }, 20_000);
  });
});
