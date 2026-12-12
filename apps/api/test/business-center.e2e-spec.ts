import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, deferred, resetDb } from './helpers.js';

describe('business center and network (Phase 5)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let bc: string;
  let dispatcher: string;
  let support: string;
  let adminB: string;
  let customer: string;
  let customerB: string;
  let opt: Record<'channel' | 'reset' | 'ticket' | 'refer' | 'noConnection' | 'billing' | 'cx', string>;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());
  const post = (auth: string, url: string, body: object) => http().post(url).set('Authorization', auth).send(body);
  const patch = (auth: string, url: string, body: object) => http().patch(url).set('Authorization', auth).send(body);
  const get = (auth: string, url: string) => http().get(url).set('Authorization', auth);
  const option = async (body: object) => (await post(admin, '/log-options', body).expect(201)).body.id as string;
  const now = () => new Date().toISOString();

  async function queueLogEdits(id: string, ...requests: (() => PromiseLike<request.Response>)[]) {
    const locked = deferred<void>();
    const release = deferred<void>();
    const lock = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM communication_logs WHERE id = ${id}::uuid FOR UPDATE`;
      locked.resolve();
      await release.promise;
    }, { timeout: 10_000 });
    const pending: Promise<request.Response>[] = [];
    try {
      await Promise.race([locked.promise, lock]);
      for (const send of requests) {
        pending.push(Promise.resolve(send()));
        await vi.waitFor(async () => {
          const [row] = await prisma.$queryRaw<{ waiting: number }[]>`
            SELECT count(*)::int AS waiting FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%communication_logs%'
          `;
          expect(row.waiting).toBe(pending.length);
        }, { timeout: 3_000 });
      }
    } finally {
      release.resolve();
      await Promise.all([lock, ...pending]);
    }
    return Promise.all(pending);
  }

  beforeEach(async () => {
    await resetDb(prisma);
    const root = await createSuperAdmin(prisma);
    const tenantA = (await createTenant(prisma, root.id)).id;
    const tenantB = (await createTenant(prisma, root.id)).id;
    admin = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'ADMIN' }));
    bc = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'BC_OFFICER' }));
    dispatcher = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'DISPATCH' }));
    support = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_SUPPORT' }));
    adminB = await bearer(app, await createUser(prisma, { tenantId: tenantB, role: 'ADMIN' }));
    customer = (await post(admin, '/customers', { firstName: 'Bea', lastName: 'Center', status: 'ACTIVE' }).expect(201)).body.id;
    customerB = (await post(adminB, '/customers', { firstName: 'Other', lastName: 'Tenant', status: 'ACTIVE' }).expect(201)).body.id;

    const reset = await option({ kind: 'ACTION', name: 'Hard Reset' });
    const ticket = await option({ kind: 'ACTION', name: 'Ticket Creation', forcesJobOrder: true });
    const refer = await option({ kind: 'ACTION', name: 'Refer to Dispatch' });
    opt = {
      channel: await option({ kind: 'CHANNEL', name: 'Call' }),
      reset,
      ticket,
      refer,
      noConnection: await option({ kind: 'CONCERN', name: 'No Connection', technicalActionIds: [reset, ticket], nonTechnicalActionIds: [reset] }),
      billing: await option({ kind: 'CONCERN', name: 'Billing' }),
      cx: await option({ kind: 'CX_CATEGORY', name: 'Complaint' }),
    };
  });

  const log = (auth: string, body: object) =>
    post(auth, '/communication-logs', { customerId: customer, channelId: opt.channel, concernId: opt.noConnection, startedAt: now(), ...body });

  describe('log options', () => {
    it('are settings: an admin writes them, a concern only lists actions of its own tenant', async () => {
      await post(bc, '/log-options', { kind: 'CHANNEL', name: 'Viber' }).expect(403);
      await post(admin, '/log-options', { kind: 'CHANNEL', name: 'call' }).expect(409);
      await post(admin, '/log-options', { kind: 'CONCERN', name: 'X', technicalActionIds: [opt.channel] }).expect(400);
      await post(adminB, '/log-options', { kind: 'CONCERN', name: 'X', technicalActionIds: [opt.reset] }).expect(400);
      expect((await get(bc, '/log-options').expect(200)).body).toHaveLength(7);
      expect((await get(adminB, '/log-options').expect(200)).body).toEqual([]);
    });
  });

  describe('communication logs', () => {
    it('enforce the concern/action matrix on the server', async () => {
      await log(bc, { serviceType: 'TECHNICAL', status: 'RESOLVED' }).expect(400);
      await log(bc, { serviceType: 'TECHNICAL', actionId: opt.refer, status: 'RESOLVED' }).expect(400);
      await log(bc, { serviceType: 'TECHNICAL', actionId: opt.ticket, status: 'CALLBACK' }).expect(400);
      await log(bc, { serviceType: 'NON_TECHNICAL', status: 'RESOLVED' }).expect(400);
      await log(bc, { serviceType: 'NON_TECHNICAL', actionId: opt.reset, status: 'RESOLVED' }).expect(201);
      await log(bc, { serviceType: 'AFTER_SALES', concernId: opt.billing, status: 'FOR_REQUEST' }).expect(201);
      // Options of the wrong kind are rejected.
      await log(bc, { serviceType: 'AFTER_SALES', concernId: opt.cx, status: 'RESOLVED' }).expect(400);
    });

    it('FOR_JO opens a dispatch job order in the same transaction; the log then stays FOR_JO', async () => {
      await log(dispatcher, { serviceType: 'TECHNICAL', actionId: opt.ticket, status: 'FOR_JO' }).expect(400);
      await log(dispatcher, { serviceType: 'TECHNICAL', actionId: opt.reset, status: 'RESOLVED', jobOrder: { type: 'REPAIR' } }).expect(400);
      const res = await log(dispatcher, { serviceType: 'TECHNICAL', actionId: opt.ticket, status: 'FOR_JO', jobOrder: { type: 'REPAIR' } }).expect(201);
      const jo = await prisma.jobOrder.findUniqueOrThrow({ where: { id: res.body.jobOrderId } });
      expect(jo).toMatchObject({ customerId: customer, type: 'REPAIR', status: 'FOR_DISPATCH' });

      await patch(bc, `/communication-logs/${res.body.id}`, { status: 'RESOLVED' }).expect(409);
      await patch(dispatcher, `/communication-logs/${res.body.id}`, { remarks: 'x' }).expect(403);
      const list = await get(bc, '/communication-logs').expect(200);
      expect(list.body[0]).toMatchObject({ id: res.body.id, jobOrder: { status: 'FOR_DISPATCH' }, concern: { name: 'No Connection' } });

      // A failed JO create leaves no log behind (unknown plan).
      const before = await prisma.communicationLog.count();
      await log(bc, { serviceType: 'TECHNICAL', actionId: opt.ticket, status: 'FOR_JO', jobOrder: { type: 'REPAIR', planId: opt.cx } }).expect(400);
      expect(await prisma.communicationLog.count()).toBe(before);
    });

    it('a callback becomes FOR_JO on update, opening the job order then', async () => {
      const res = await log(bc, { serviceType: 'TECHNICAL', actionId: opt.reset, status: 'CALLBACK' }).expect(201);
      await patch(bc, `/communication-logs/${res.body.id}`, { status: 'FOR_JO' }).expect(400);
      const updated = await patch(bc, `/communication-logs/${res.body.id}`, { status: 'FOR_JO', jobOrder: { type: 'VISIT' } }).expect(200);
      expect(updated.body.jobOrderId).toBeTruthy();
      expect(updated.body.actionId).toBe(opt.reset);
    });

    it.each(['conversion first', 'edit first'] as const)('preserves the linked callback with %s', async (ordering) => {
      const { body: callback } = await log(bc, { serviceType: 'TECHNICAL', actionId: opt.reset, status: 'CALLBACK', remarks: 'Original' }).expect(201);
      const path = `/communication-logs/${callback.id}`;
      const convert = () => patch(bc, path, { status: 'FOR_JO', jobOrder: { type: 'VISIT' } });
      const edit = () => patch(admin, path, { status: 'RESOLVED', remarks: 'Ordinary edit' });
      const conversionFirst = ordering === 'conversion first';
      const [first, second] = await queueLogEdits(callback.id, ...(conversionFirst ? [convert, edit] : [edit, convert]));
      const [converted, edited] = conversionFirst ? [first, second] : [second, first];

      expect(converted.status).toBe(200);
      const saved = await prisma.communicationLog.findUniqueOrThrow({ where: { id: callback.id } });
      expect(saved).toMatchObject({
        status: 'FOR_JO', jobOrderId: converted.body.jobOrderId,
        remarks: conversionFirst ? 'Original' : 'Ordinary edit',
      });
      expect(edited.status).toBe(conversionFirst ? 409 : 200);
      expect(saved.updatedAt.toISOString()).toBe(converted.body.updatedAt);
      expect(saved.updatedById).toBe(converted.body.updatedById);
      expect(await prisma.jobOrder.findMany({ where: { customerId: customer } })).toMatchObject([
        { id: saved.jobOrderId, type: 'VISIT', status: 'FOR_DISPATCH' },
      ]);

      await patch(adminB, path, { remarks: 'Foreign edit' }).expect(404);
      await patch(dispatcher, path, { remarks: 'Unauthorized edit' }).expect(403);
      expect(await prisma.communicationLog.findUnique({ where: { id: callback.id } })).toEqual(saved);

      // The linked status also stays in place for an edit that omits it.
      await patch(admin, path, { remarks: 'Customer notified' }).expect(200);
      const readback = await get(bc, `/communication-logs?customerId=${customer}`).expect(200);
      expect(readback.body).toMatchObject([
        { id: saved.id, status: 'FOR_JO', remarks: 'Customer notified', jobOrder: { id: saved.jobOrderId } },
      ]);
    });

    it('rejects a waiting conversion if the first edit changes which actions are allowed', async () => {
      const { body: callback } = await log(bc, {
        serviceType: 'TECHNICAL', concernId: opt.billing, actionId: opt.refer, status: 'CALLBACK',
      }).expect(201);
      const path = `/communication-logs/${callback.id}`;
      const [edited, converted] = await queueLogEdits(callback.id,
        () => patch(admin, path, { concernId: opt.noConnection, actionId: opt.reset, remarks: 'Signal issue' }),
        () => patch(bc, path, { actionId: opt.refer, status: 'FOR_JO', jobOrder: { type: 'VISIT' } }),
      );
      expect(edited.status).toBe(200);
      const saved = await prisma.communicationLog.findUniqueOrThrow({ where: { id: callback.id } });
      expect(saved).toMatchObject({
        concernId: opt.noConnection, actionId: opt.reset, status: 'CALLBACK', jobOrderId: null, remarks: 'Signal issue',
      });
      expect(saved.updatedAt.toISOString()).toBe(edited.body.updatedAt);
      expect(saved.updatedById).toBe(edited.body.updatedById);
      expect(converted.status).toBe(400);
      expect(converted.body.message).toBe('Action not allowed for this concern');
      expect(await prisma.jobOrder.count({ where: { customerId: customer } })).toBe(0);
    });

    it('commits only one order and one history entry when two employees convert a callback', async () => {
      const { body: callback } = await log(bc, { serviceType: 'TECHNICAL', actionId: opt.reset, status: 'CALLBACK' }).expect(201);
      const path = `/communication-logs/${callback.id}`;
      const [first, second] = await queueLogEdits(callback.id,
        () => patch(bc, path, { status: 'FOR_JO', remarks: 'First', jobOrder: { type: 'VISIT' } }),
        () => patch(admin, path, { status: 'FOR_JO', remarks: 'Second', jobOrder: { type: 'REPAIR' } }),
      );
      expect(first.status).toBe(200);
      expect(second.status).toBe(409);
      expect(await prisma.communicationLog.findUnique({ where: { id: callback.id } })).toMatchObject({
        status: 'FOR_JO', jobOrderId: first.body.jobOrderId, remarks: 'First', updatedById: first.body.updatedById,
      });
      const jobs = await prisma.jobOrder.findMany({ where: { customerId: customer }, include: { history: true } });
      expect(jobs).toMatchObject([{ id: first.body.jobOrderId, type: 'VISIT', history: [{ toStatus: 'FOR_DISPATCH' }] }]);
    });

    it('are tenant-scoped', async () => {
      await log(bc, { serviceType: 'AFTER_SALES', status: 'RESOLVED' }).expect(201);
      await log(adminB, { serviceType: 'AFTER_SALES', status: 'RESOLVED' }).expect(400);
      await post(adminB, '/communication-logs', {
        customerId: customerB, channelId: opt.channel, concernId: opt.noConnection, serviceType: 'AFTER_SALES', status: 'RESOLVED', startedAt: now(),
      }).expect(400);
      expect((await get(adminB, '/communication-logs').expect(200)).body).toEqual([]);
    });
  });

  describe('outbound, CX, inquiries', () => {
    it('call-outs match the customer status, and ADS/PDS lists are customer filters', async () => {
      const call = { customerId: customer, callType: 'ADS', callStatus: 'CONTACTED', calledAt: now() };
      await post(bc, '/outbound-calls', call).expect(409);
      await patch(admin, `/customers/${customer}`, { status: 'ADS' }).expect(200);
      await post(dispatcher, '/outbound-calls', call).expect(403);
      await post(bc, '/outbound-calls', call).expect(201);
      expect((await get(bc, '/customers?status=ADS').expect(200)).body.map((c: { id: string }) => c.id)).toEqual([customer]);
      expect((await get(bc, '/customers?status=PDS').expect(200)).body).toEqual([]);
      expect((await get(support, '/outbound-calls').expect(200)).body).toHaveLength(1);
    });

    it('CX logs take a CX category; inquiries name a customer or a person', async () => {
      await post(bc, '/cx-logs', { customerId: customer, categoryId: opt.channel, occurredAt: now() }).expect(400);
      await post(bc, '/cx-logs', { customerId: customer, categoryId: opt.cx, surveyType: 'PIS', occurredAt: now() }).expect(201);

      await post(bc, '/inquiries', { type: 'CLIENT', concern: 'Rates', occurredAt: now() }).expect(400);
      await post(bc, '/inquiries', { type: 'NON_CLIENT', customerId: customer, name: 'Walk-in', concern: 'Rates', occurredAt: now() }).expect(400);
      await post(bc, '/inquiries', { type: 'CLIENT', customerId: customer, concern: 'Rates', occurredAt: now() }).expect(201);
      await post(bc, '/inquiries', { type: 'NON_CLIENT', name: 'Walk-in', concern: 'Coverage', occurredAt: now() }).expect(201);
      expect((await get(bc, '/inquiries').expect(200)).body).toHaveLength(2);
      expect((await get(adminB, '/inquiries').expect(200)).body).toEqual([]);
    });
  });

  describe('surveys', () => {
    it('pages PIS eligibility across installed activations and excludes unqualified or other-tenant orders', async () => {
      const activation = async (status: 'ACTIVATED' | 'FOC_INSTALLED' | 'FOR_DISPATCH', customerId = customer) => {
        const auth = customerId === customer ? admin : adminB;
        const jo = (await post(auth, '/job-orders', { type: 'REPAIR', customerId }).expect(201)).body.id;
        return prisma.jobOrder.update({ where: { id: jo }, data: { type: 'ACTIVATION', status } });
      };
      const activated = await activation('ACTIVATED');
      const installed = await activation('FOC_INSTALLED');
      await activation('FOR_DISPATCH');
      await activation('ACTIVATED', customerB);
      const first = await get(bc, '/surveys/eligible-job-orders?type=PIS&limit=1').expect(200);
      expect(first.body.map((j: { id: string }) => j.id)).toEqual([installed.id]);
      const second = await get(bc, `/surveys/eligible-job-orders?type=PIS&limit=1&after=${installed.id}`).expect(200);
      expect(second.body.map((j: { id: string }) => j.id)).toEqual([activated.id]);
      await post(dispatcher, '/surveys', { jobOrderId: installed.id, type: 'PIS', callStatus: 'BUSY_TONE', calledAt: now() }).expect(403);
      await post(bc, '/surveys', { jobOrderId: installed.id, type: 'PIS', callStatus: 'BUSY_TONE', calledAt: now() }).expect(201);
      expect((await get(adminB, '/surveys').expect(200)).body).toEqual([]);
      await http().put('/role-restrictions').set('Authorization', admin).send({
        role: 'BC_OFFICER', module: 'BUSINESS_CENTER', restricted: true,
      }).expect(200);
      await get(bc, '/surveys/eligible-job-orders?type=PIS').expect(403);
    });

    it('only eligible job orders, ratings iff contacted, one per JO per type', async () => {
      const jo = (await post(dispatcher, '/job-orders', { type: 'REPAIR', customerId: customer }).expect(201)).body.id;
      const survey = { jobOrderId: jo, type: 'PRS', callStatus: 'CONTACTED', calledAt: now(), ratings: [5, 4, 5, 5, 3, 4, 5, 5, 5] };
      await post(bc, '/surveys', survey).expect(409);
      await prisma.jobOrder.update({ where: { id: jo }, data: { status: 'RESOLVED' } });
      expect((await get(bc, '/surveys/eligible-job-orders?type=PRS').expect(200)).body.map((j: { id: string }) => j.id)).toEqual([jo]);
      await post(bc, '/surveys', { ...survey, type: 'PIS' }).expect(409);

      await post(bc, '/surveys', { ...survey, ratings: undefined }).expect(400);
      await post(bc, '/surveys', { ...survey, ratings: null }).expect(400);
      await post(bc, '/surveys', { ...survey, ratings: [5, 5] }).expect(400);
      await post(bc, '/surveys', { ...survey, ratings: [6, 4, 5, 5, 3, 4, 5, 5, 5] }).expect(400);
      await post(bc, '/surveys', { ...survey, callStatus: 'BUSY_TONE' }).expect(400);
      await post(bc, '/surveys', survey).expect(201);
      await post(bc, '/surveys', { ...survey, callStatus: 'BUSY_TONE', ratings: undefined }).expect(409);
      expect((await get(bc, '/surveys/eligible-job-orders?type=PRS').expect(200)).body).toEqual([]);
      await post(adminB, '/surveys', survey).expect(400);
    });
  });

  describe('network', () => {
    it('outages: BC and admins write them; resolved = resolvedAt set', async () => {
      const outage = { type: 'REPORTED', area: 'Calapan', startedAt: '2026-11-20T01:00:00Z' };
      await post(dispatcher, '/outages', outage).expect(403);
      await post(bc, '/outages', { ...outage, resolvedAt: '2026-11-20T00:00:00Z' }).expect(400);
      const id = (await post(bc, '/outages', outage).expect(201)).body.id;
      expect((await get(bc, '/outages?open=true').expect(200)).body).toHaveLength(1);
      await patch(bc, `/outages/${id}`, { resolvedAt: '2026-11-19T00:00:00Z' }).expect(400);
      await patch(bc, `/outages/${id}`, { resolvedAt: '2026-11-20T03:00:00Z' }).expect(200);
      expect((await get(bc, '/outages?open=true').expect(200)).body).toEqual([]);
      expect((await get(bc, '/outages?open=false').expect(200)).body).toHaveLength(1);
      await patch(adminB, `/outages/${id}`, { area: 'x' }).expect(404);
    });
  });
});
