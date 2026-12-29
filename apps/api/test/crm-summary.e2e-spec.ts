import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { businessDay } from '../src/job-orders/numbers.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';

// Tenants default to Asia/Manila (UTC+8, no DST). Its month starts 8 hours before the UTC month does, so a row
// one minute into the Manila month proves the strips use the tenant timezone, not UTC.
const manilaMonthStart = () => {
  const local = new Date(Date.now() + 8 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - 8 * 3_600_000);
};
const MIN = 60_000;

describe('KPI summary endpoints: CRM areas (Task 6)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantA: string;
  let tenantB: string;
  let rootId: string;
  let admin: string;
  let viewer: string;
  let salesAgent: string;
  let salesAgentId: string;
  let technician: string;
  let technicianId: string;
  let bcOfficer: string;
  let adminB: string;
  let rootAuth: string;
  let seq = 0;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  const get = (auth: string, url: string) => request(app.getHttpServer()).get(url).set('Authorization', auth);
  const body = async (auth: string, url: string) => (await get(auth, url).expect(200)).body;
  const actors = () => ({ createdById: rootId, updatedById: rootId });

  const customer = (tenantId: string, extra: Record<string, unknown> = {}) =>
    prisma.customer.create({ data: { tenantId, status: 'ACTIVE', firstName: 'C', lastName: `${++seq}`, ...actors(), ...extra } });
  const jobOrder = (tenantId: string, customerId: string, status: string, extra: Record<string, unknown> = {}) =>
    prisma.jobOrder.create({
      data: { tenantId, customerId, joNumber: `JO-${++seq}`, type: 'ACTIVATION', status: status as never, source: 'INTERNAL', joAt: new Date(), ...actors(), ...extra },
    });

  beforeEach(async () => {
    await resetDb(prisma);
    const root = await createSuperAdmin(prisma);
    rootId = root.id;
    rootAuth = await bearer(app, root);
    tenantA = (await createTenant(prisma, root.id)).id;
    tenantB = (await createTenant(prisma, root.id)).id;
    admin = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'ADMIN' }));
    viewer = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'VIEWER' }));
    const agent = await createUser(prisma, { tenantId: tenantA, role: 'SALES_AGENT' });
    salesAgentId = agent.id;
    salesAgent = await bearer(app, agent);
    const tech = await createUser(prisma, { tenantId: tenantA, role: 'TECHNICIAN' });
    technicianId = tech.id;
    technician = await bearer(app, tech);
    bcOfficer = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'BC_OFFICER' }));
    adminB = await bearer(app, await createUser(prisma, { tenantId: tenantB, role: 'ADMIN' }));
  });

  it('a platform administrator narrows every CRM strip to one tenant, in that tenant\'s timezone', async () => {
    // Honolulu is UTC-10: its month starts 10 hours after the UTC month does.
    await prisma.tenant.update({ where: { id: tenantB }, data: { timezone: 'Pacific/Honolulu' } });
    const local = new Date(Date.now() - 10 * 3_600_000);
    const honoluluStart = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) + 10 * 3_600_000);
    await customer(tenantA);
    await customer(tenantB, { createdAt: new Date(honoluluStart.getTime() + MIN) });
    await customer(tenantB, { createdAt: new Date(honoluluStart.getTime() - MIN) });
    const cb = await customer(tenantB);
    await jobOrder(tenantB, cb.id, 'ACTIVATED', { activatedAt: new Date(honoluluStart.getTime() - MIN) });
    await jobOrder(tenantB, cb.id, 'FOR_DISPATCH');
    await jobOrder(tenantA, (await customer(tenantA)).id, 'FOR_DISPATCH');

    expect(await body(rootAuth, `/customers/summary?tenantId=${tenantB}`)).toEqual({ total: 3, active: 3, prospects: 0, newThisMonth: 2 });
    expect((await body(rootAuth, '/customers/summary')).total).toBe(5);
    expect(await body(rootAuth, `/job-orders/summary?tenantId=${tenantB}`)).toEqual({ toVerify: 0, forDispatch: 1, inField: 0, activatedThisMonth: 0 });
    expect((await body(rootAuth, '/job-orders/summary')).forDispatch).toBe(2);
    expect((await body(rootAuth, `/leads/summary?tenantId=${tenantB}`)).leads).toBe(0);
    expect((await body(rootAuth, `/dispatches/summary?tenantId=${tenantB}`)).date).toBe(businessDay(new Date(), 'Pacific/Honolulu'));
    expect((await body(rootAuth, `/business-center/summary?tenantId=${tenantB}`)).inquiries.total).toBe(0);
    // A tenant administrator cannot widen to another tenant.
    expect((await body(adminB, `/customers/summary?tenantId=${tenantA}`)).total).toBe(3);
  });

  it('requires a login', async () => {
    for (const url of ['/job-orders/summary', '/customers/summary', '/leads/summary', '/dispatches/summary', '/business-center/summary']) {
      await request(app.getHttpServer()).get(url).expect(401);
    }
  });

  it('job orders: four numbers, own tenant only, soft-deleted out, month in the tenant timezone', async () => {
    const start = manilaMonthStart();
    const c = await customer(tenantA);
    for (const s of ['FOR_VERIFICATION', 'FOR_VALIDATION', 'FOR_CONFIRMATION']) await jobOrder(tenantA, c.id, s);
    await jobOrder(tenantA, c.id, 'FOR_DISPATCH');
    await jobOrder(tenantA, c.id, 'FOR_DISPATCH', { deletedAt: new Date() });
    await jobOrder(tenantA, c.id, 'DISPATCHED');
    await jobOrder(tenantA, c.id, 'PENDING');
    await jobOrder(tenantA, c.id, 'CANCELLED');
    await jobOrder(tenantA, c.id, 'ACTIVATED', { activatedAt: new Date(start.getTime() + MIN) });
    await jobOrder(tenantA, c.id, 'ACTIVATED', { activatedAt: new Date(start.getTime() - MIN) });
    const cb = await customer(tenantB);
    for (const s of ['FOR_VERIFICATION', 'FOR_DISPATCH', 'DISPATCHED', 'ACTIVATED']) await jobOrder(tenantB, cb.id, s, { activatedAt: new Date() });

    const expected = { toVerify: 3, forDispatch: 1, inField: 2, activatedThisMonth: 1 };
    expect(await body(admin, '/job-orders/summary')).toEqual(expected);
    expect(await body(viewer, '/job-orders/summary')).toEqual(expected);
    expect(await body(adminB, '/job-orders/summary')).toEqual({ toVerify: 1, forDispatch: 1, inField: 1, activatedThisMonth: 1 });
  });

  it('job orders: a sales agent only counts their own', async () => {
    const c = await customer(tenantA);
    await jobOrder(tenantA, c.id, 'FOR_VERIFICATION', { agentId: salesAgentId });
    await jobOrder(tenantA, c.id, 'FOR_VERIFICATION');
    await jobOrder(tenantA, c.id, 'FOR_DISPATCH');
    expect(await body(salesAgent, '/job-orders/summary')).toEqual({ toVerify: 1, forDispatch: 0, inField: 0, activatedThisMonth: 0 });
  });

  it('customers: counts by status, soft-deleted and other tenants excluded', async () => {
    const start = manilaMonthStart();
    await customer(tenantA);
    await customer(tenantA, { createdAt: new Date(start.getTime() - MIN) });
    await customer(tenantA, { status: 'PROSPECT', createdAt: new Date(start.getTime() + MIN) });
    await customer(tenantA, { deletedAt: new Date() });
    await customer(tenantB);
    expect(await body(admin, '/customers/summary')).toEqual({ total: 3, active: 2, prospects: 1, newThisMonth: 2 });
    expect(await body(adminB, '/customers/summary')).toEqual({ total: 1, active: 1, prospects: 0, newThisMonth: 1 });
  });

  it('leads: pipeline numbers, tenant scoped; a technician has no access', async () => {
    const start = manilaMonthStart();
    const c = await customer(tenantA);
    const lead = (status: string, extra: Record<string, unknown> = {}) =>
      prisma.lead.create({ data: { tenantId: tenantA, customerId: c.id, status: status as never, ...actors(), ...extra } });
    await lead('LEAD');
    await lead('LEAD', { agentId: salesAgentId });
    await lead('OPPORTUNITY');
    await lead('NOT_INTERESTED');
    await lead('FINANCIAL_CONCERN');
    const closed = await jobOrder(tenantA, c.id, 'FOR_VERIFICATION', { closedDealAt: new Date(start.getTime() + MIN) });
    const closedBefore = await jobOrder(tenantA, c.id, 'FOR_VERIFICATION', { closedDealAt: new Date(start.getTime() - MIN) });
    await lead('OTHERS', { jobOrderId: closed.id });
    await lead('OTHERS', { jobOrderId: closedBefore.id });
    const cb = await customer(tenantB);
    await prisma.lead.create({ data: { tenantId: tenantB, customerId: cb.id, status: 'LEAD', ...actors() } });

    expect(await body(admin, '/leads/summary')).toEqual({ leads: 2, opportunities: 1, closedThisMonth: 1, lost: 2 });
    expect(await body(adminB, '/leads/summary')).toEqual({ leads: 1, opportunities: 0, closedThisMonth: 0, lost: 0 });
    // SALES_AGENT reads only leads they own or created.
    expect((await body(salesAgent, '/leads/summary')).leads).toBe(1);
    await get(technician, '/leads/summary').expect(403);
  });

  it('dispatch: one business day of rows and the active crews; own rows for a technician; sales agent denied', async () => {
    const c = await customer(tenantA);
    const jo = await jobOrder(tenantA, c.id, 'DISPATCHED');
    const today = businessDay(new Date(), 'Asia/Manila');
    const yesterday = businessDay(new Date(Date.now() - 24 * 3_600_000), 'Asia/Manila');
    const row = (tenantId: string, dispatchDate: string, extra: Record<string, unknown> = {}) =>
      prisma.jobOrderDispatch.create({ data: { tenantId, jobOrderId: jo.id, dispatchDate: new Date(dispatchDate), dispatchedAt: new Date(), ...actors(), ...extra } });
    await row(tenantA, today, { leaderId: technicianId });
    await row(tenantA, today, { endedAt: new Date() });
    await row(tenantA, yesterday);
    await row(tenantB, today);
    await prisma.crew.create({ data: { tenantId: tenantA, name: 'Crew 1', ...actors() } });
    await prisma.crew.create({ data: { tenantId: tenantA, name: 'Crew 2', ...actors() } });
    await prisma.crew.create({ data: { tenantId: tenantA, name: 'Old crew', isActive: false, ...actors() } });
    await prisma.crew.create({ data: { tenantId: tenantB, name: 'Crew B', ...actors() } });

    expect(await body(admin, '/dispatches/summary')).toEqual({ date: today, dispatches: 2, stillOut: 1, finished: 1, activeCrews: 2 });
    expect(await body(admin, `/dispatches/summary?date=${yesterday}`)).toEqual({ date: yesterday, dispatches: 1, stillOut: 1, finished: 0, activeCrews: 2 });
    expect(await body(adminB, '/dispatches/summary')).toEqual({ date: today, dispatches: 1, stillOut: 1, finished: 0, activeCrews: 1 });
    expect(await body(technician, '/dispatches/summary')).toEqual({ date: today, dispatches: 1, stillOut: 1, finished: 0, activeCrews: 0 });
    await get(salesAgent, '/dispatches/summary').expect(403);
  });

  it('business center: per sub-page numbers for the month, own tenant only; sales agent denied', async () => {
    const start = manilaMonthStart();
    const inside = new Date(start.getTime() + MIN);
    const before = new Date(start.getTime() - MIN);
    const c = await customer(tenantA);
    const c2 = await customer(tenantA);
    const jo = await jobOrder(tenantA, c.id, 'ACTIVATED');
    const opt = (kind: string, name: string) => prisma.logOption.create({ data: { tenantId: tenantA, kind: kind as never, name, ...actors() } });
    const [channel, concern, category] = await Promise.all([opt('CHANNEL', 'Phone'), opt('CONCERN', 'No signal'), opt('CX_CATEGORY', 'Praise')]);
    const log = (status: string, startedAt: Date, jobOrderId?: string) =>
      prisma.communicationLog.create({
        data: { tenantId: tenantA, customerId: c.id, channelId: channel.id, serviceType: 'TECHNICAL', concernId: concern.id, status: status as never, startedAt, jobOrderId, ...actors() },
      });
    await log('RESOLVED', inside);
    await log('CALLBACK', inside);
    await log('FOR_JO', inside, jo.id);
    await log('RESOLVED', before);
    const call = (callType: 'ADS' | 'PDS', callStatus: string, calledAt: Date) =>
      prisma.outboundCallLog.create({ data: { tenantId: tenantA, customerId: c.id, callType, callStatus: callStatus as never, calledAt, createdById: rootId } });
    await call('ADS', 'CONTACTED', inside);
    await call('PDS', 'CBR', inside);
    await call('PDS', 'CONTACTED', before);
    await prisma.surveyCallLog.create({ data: { tenantId: tenantA, jobOrderId: jo.id, customerId: c.id, type: 'PIS', callStatus: 'CBR', calledAt: inside, createdById: rootId } });
    const cx = (customerId: string, surveyType: 'PIS' | 'PRS' | null, occurredAt: Date) =>
      prisma.customerExperienceLog.create({ data: { tenantId: tenantA, customerId, categoryId: category.id, surveyType, occurredAt, createdById: rootId } });
    await cx(c.id, 'PIS', inside);
    await cx(c.id, 'PRS', inside);
    await cx(c2.id, null, inside);
    const inquiry = (tenantId: string, type: 'CLIENT' | 'NON_CLIENT', occurredAt: Date) =>
      prisma.inquiry.create({ data: { tenantId, type, concern: 'Rates', occurredAt, createdById: rootId, ...(type === 'CLIENT' ? { customerId: c.id } : { name: 'Walk-in' }) } });
    await inquiry(tenantA, 'CLIENT', inside);
    await inquiry(tenantA, 'NON_CLIENT', inside);
    await inquiry(tenantA, 'NON_CLIENT', before);
    const cb = await customer(tenantB);
    await prisma.inquiry.create({ data: { tenantId: tenantB, type: 'CLIENT', customerId: cb.id, concern: 'Other', occurredAt: inside, createdById: rootId } });

    expect(await body(admin, '/business-center/summary')).toEqual({
      communicationLogs: { thisMonth: 3, open: 2, resolved: 1, withJobOrder: 1 },
      outboundCalls: { thisMonth: 2, ads: 1, pds: 1, contacted: 1 },
      surveys: { thisMonth: 1, pis: 1, prs: 0, contacted: 0 },
      cxLogs: { thisMonth: 3, customers: 2, pis: 1, prs: 1 },
      inquiries: { thisMonth: 2, client: 1, nonClient: 1, total: 3 },
    });
    expect((await body(adminB, '/business-center/summary')).inquiries).toEqual({ thisMonth: 1, client: 1, nonClient: 0, total: 1 });
    expect((await body(bcOfficer, '/business-center/summary')).outboundCalls.thisMonth).toBe(2);
    await get(salesAgent, '/business-center/summary').expect(403);
  });
});
