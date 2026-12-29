import type { INestApplication } from '@nestjs/common';
import { JOB_ORDER_STATUSES, ROLES, type JobOrderStatus, type Role } from '@nexus/shared';
import request from 'supertest';
import { TRANSITIONS } from '../src/job-orders/transitions.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { expectedTransitions, type ExpectedTransition } from './fixtures/job-order-transitions.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
const T0 = new Date('2026-01-05T01:00:00Z');
const hours = (h: number) => new Date(T0.getTime() + h * 3_600_000);

// Every field any transition may require, consistent with the seeded dates below.
let accountSeq = 0;
let planA = '';
let crewA = '';
const fullInput = () => ({
  note: 'because',
  installationSchedule: hours(48).toISOString(),
  dispatchedAt: hours(1).toISOString(),
  completedAt: hours(3).toISOString(),
  activatedAt: hours(4).toISOString(),
  napCode: 'NAP-001',
  napPortNumber: 3,
  modemSerialNumber: 'MDM-1',
  bundleBoxSerialNumber: 'BOX-1',
  convergeJoNumber: 'CV-1',
  accountNumber: `ACC-${++accountSeq}`,
  orderNumber: 'ORD-1',
  planId: planA,
  qualityEvaluation: 'STANDARD',
  crewId: crewA,
});

describe('job orders (0002, 0009)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantA: string;
  let tenantB: string;
  let customerA: string;
  let customerB: string;
  let sourceA: string;
  const users = {} as Record<Role, { id: string; auth: string }>;
  let adminB: string;
  let seq = 0;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    await resetDb(prisma);
    const root = await createSuperAdmin(prisma);
    tenantA = (await createTenant(prisma, root.id)).id;
    tenantB = (await createTenant(prisma, root.id)).id;
    users.SUPER_ADMIN = { id: root.id, auth: await bearer(app, root) };
    for (const role of ROLES.filter((r) => r !== 'SUPER_ADMIN')) {
      const u = await createUser(prisma, { tenantId: tenantA, role });
      users[role] = { id: u.id, auth: await bearer(app, u) };
    }
    adminB = await bearer(app, await createUser(prisma, { tenantId: tenantB, role: 'ADMIN' }));
    const customer = (tenantId: string) =>
      prisma.customer.create({
        data: { tenantId, status: 'PROSPECT', firstName: 'Cora', lastName: 'Customer', createdById: root.id, updatedById: root.id },
      });
    customerA = (await customer(tenantA)).id;
    customerB = (await customer(tenantB)).id;
    planA = (
      await prisma.plan.create({ data: { tenantId: tenantA, family: 'Fiber', name: 'Fiber 100', createdById: root.id, updatedById: root.id } })
    ).id;
    sourceA = (await prisma.salesSource.create({ data: { tenantId: tenantA, name: 'Walk-in', createdById: root.id, updatedById: root.id } })).id;
    const tech = users.TECHNICIAN.id;
    crewA = (
      await prisma.crew.create({
        data: { tenantId: tenantA, name: 'Crew A', leaderId: tech, createdById: root.id, updatedById: root.id, members: { create: [{ userId: tech }] } },
      })
    ).id;
  });
  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());

  /** A JO sitting in `status`, with the dates a JO in that status would have. */
  const seedJobOrder = (status: JobOrderStatus, type: 'ACTIVATION' | 'REPAIR', tenantId = tenantA, customerId = customerA) => {
    const fieldStage = ['DISPATCHED', 'PENDING', 'OVERSPAN', 'RESCHEDULED', 'FULL_NAP', 'FOC_INSTALLED', 'CANCELLED'].includes(status);
    return prisma.jobOrder.create({
      data: {
        tenantId,
        customerId,
        joNumber: `SEED-${++seq}`,
        type,
        status,
        source: 'INTERNAL',
        joAt: T0,
        agentId: users.SALES_AGENT.id,
        dispatchedAt: fieldStage ? hours(1) : null,
        completedAt: status === 'FOC_INSTALLED' ? hours(2) : null,
        createdById: users.ADMIN.id,
        updatedById: users.ADMIN.id,
        dispatches: status === 'DISPATCHED' ? { create: {
          tenantId, dispatchedAt: hours(1), dispatchDate: new Date(hours(1).toISOString().slice(0, 10)),
          createdById: users.ADMIN.id, updatedById: users.ADMIN.id,
        } } : undefined,
      },
      include: { dispatches: true },
    });
  };

  const move = (auth: string, id: string, body: object) =>
    http().post(`/job-orders/${id}/transitions`).set('Authorization', auth).send(body);

  /** A role that may update job orders in general but is not allowed this transition. */
  const outsider = (rule: ExpectedTransition): Role =>
    (['DISPATCH', 'SALES_SUPPORT', 'BC_OFFICER'] as const).find((r) => !rule.roles.includes(r))!;

  describe('every transition in the table', () => {
    const cases = expectedTransitions.flatMap((rule) =>
      rule.from.map((from) => ({ rule, from, type: rule.activation === false ? ('REPAIR' as const) : ('ACTIVATION' as const) })),
    );

    it('matches the edges, roles and job types specified by ADR 0002', () => {
      const normalize = (rules: readonly ExpectedTransition[]) =>
        rules.flatMap((rule) => rule.from.map((from) =>
          JSON.stringify([from, rule.to, rule.activation ?? 'any', [...rule.roles].sort()]),
        )).sort();
      expect(normalize(TRANSITIONS)).toEqual(normalize(expectedTransitions));
    });

    async function expectUnchanged(id: string, status: JobOrderStatus) {
      expect((await prisma.jobOrder.findUniqueOrThrow({ where: { id } })).status).toBe(status);
      expect(await prisma.jobOrderStatusHistory.count({ where: { jobOrderId: id } })).toBe(0);
    }

    it.each(cases)('$from → $rule.to ($type)', async ({ rule, from, type }) => {
      for (const role of rule.roles) {
        const jo = await seedJobOrder(from, type);
        const ok = await move(users[role].auth, jo.id, { to: rule.to, ...fullInput(), expectedDispatchId: jo.dispatches[0]?.id }).expect(200);
        expect(ok.body.status).toBe(rule.to);
        expect((await prisma.jobOrder.findUniqueOrThrow({ where: { id: jo.id } })).status).toBe(rule.to);
        const history = await prisma.jobOrderStatusHistory.findMany({ where: { jobOrderId: jo.id } });
        expect(history).toMatchObject([{ fromStatus: from, toStatus: rule.to, createdById: users[role].id }]);
      }

      // Wrong role: 403, nothing changes.
      const jo2 = await seedJobOrder(from, type);
      await move(users[outsider(rule)].auth, jo2.id, { to: rule.to, ...fullInput(), expectedDispatchId: jo2.dispatches[0]?.id }).expect(403);
      await expectUnchanged(jo2.id, from);

      // Wrong starting status: 409.
      const wrongFrom = JOB_ORDER_STATUSES.find(
        (s) => !expectedTransitions.some((r) => r.to === rule.to && r.from.includes(s)) && s !== rule.to,
      )!;
      const jo3 = await seedJobOrder(wrongFrom, type);
      await move(users.ADMIN.auth, jo3.id, { to: rule.to, ...fullInput() }).expect(409);
      await expectUnchanged(jo3.id, wrongFrom);
    });

    it('refuses activation of a repair without changing its status or history', async () => {
      const jo = await seedJobOrder('DISPATCHED', 'REPAIR');
      await move(users.DISPATCH.auth, jo.id, { to: 'ACTIVATED', ...fullInput() }).expect(409);
      await expectUnchanged(jo.id, 'DISPATCHED');
    });
  });

  describe('creation and numbering', () => {
    it('a close deal starts in FOR_VERIFICATION, owned by the agent, with an ACT number', async () => {
      const res = await http()
        .post('/job-orders')
        .set('Authorization', users.SALES_AGENT.auth)
        .send({
          type: 'ACTIVATION',
          customerId: customerA,
          planId: planA,
          installationType: 'New',
          salesSourceId: sourceA,
          closedDealAt: new Date().toISOString(),
          agentId: users.SALES_SUPPORT.id,
        })
        .expect(201);
      expect(res.body).toMatchObject({ status: 'FOR_VERIFICATION', agentId: users.SALES_AGENT.id });
      expect(res.body.joNumber).toMatch(/^ACT-\d{8}-\d{4}$/);
      const history = await prisma.jobOrderStatusHistory.findMany({ where: { jobOrderId: res.body.id } });
      expect(history).toMatchObject([{ fromStatus: null, toStatus: 'FOR_VERIFICATION' }]);
    });

    it('rejects incomplete close deals and close deals from Dispatch', async () => {
      const auth = users.SALES_SUPPORT.auth;
      const res = await http().post('/job-orders').set('Authorization', auth).send({ type: 'ACTIVATION', customerId: customerA }).expect(400);
      expect(res.body.message).toMatch(/planId, installationType, salesSourceId, closedDealAt/);
      await http()
        .post('/job-orders')
        .set('Authorization', users.DISPATCH.auth)
        .send({ type: 'ACTIVATION', customerId: customerA, planId: planA, installationType: 'x', salesSourceId: sourceA, closedDealAt: new Date() })
        .expect(403);
    });

    it('instant installs start in FOR_DISPATCH with a plan, source, type and the plan’s KYC', async () => {
      const create = (body: object, auth = users.DISPATCH.auth) => http().post('/job-orders').set('Authorization', auth).send({ type: 'ACTIVATION', customerId: customerA, instantInstall: true, ...body });
      const res = await create({}).expect(400);
      expect(res.body.message).toBe('Required for an instant install: planId, installationType, salesSourceId');
      const full = { planId: planA, installationType: 'New', salesSourceId: sourceA, source: 'CONVERGE', convergeJoNumber: 'CV-123' };
      const jo = (await create(full).expect(201)).body;
      expect(jo).toMatchObject({ status: 'FOR_DISPATCH', instantInstall: true, source: 'CONVERGE', convergeJoNumber: 'CV-123', closedDealAt: null });
      expect(jo.joNumber).toMatch(/^ACT-/);
      // Sales roles open activations as close deals, not instant installs (0002).
      await create(full, users.SALES_AGENT.auth).expect(403);
      await create({ ...full, type: 'REPAIR' }).expect(400);

      const kycPlan = (
        await prisma.plan.create({ data: { tenantId: tenantA, family: 'Fiber', name: 'Fiber KYC', requiredKycKinds: ['ID_FRONT'], createdById: users.ADMIN.id, updatedById: users.ADMIN.id } })
      ).id;
      expect((await create({ ...full, planId: kycPlan }).expect(400)).body.message).toMatch(/Missing KYC files: ID_FRONT/);
      await http().post(`/customers/${customerA}/kyc-files`).set('Authorization', users.ADMIN.auth).field('kind', 'ID_FRONT').attach('file', PNG, 'id.png').expect(201);
      await create({ ...full, planId: kycPlan }).expect(201);
    });

    it('non-sales job orders start in FOR_DISPATCH', async () => {
      const res = await http().post('/job-orders').set('Authorization', users.DISPATCH.auth).send({ type: 'REPAIR', customerId: customerA }).expect(201);
      expect(res.body).toMatchObject({ status: 'FOR_DISPATCH', agentId: null });
      expect(res.body.joNumber).toMatch(/^REP-/);
    });

    it('gives concurrent creates distinct, gapless numbers', async () => {
      const results = await Promise.all(
        Array.from({ length: 20 }, () =>
          http().post('/job-orders').set('Authorization', users.ADMIN.auth).send({ type: 'OSP', customerId: customerA }),
        ),
      );
      expect(results.map((r) => r.status)).toEqual(Array(20).fill(201));
      const suffixes = results.map((r) => Number(r.body.joNumber.slice(-4))).sort((a, b) => a - b);
      expect(suffixes).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    });
  });

  describe('server-side rules', () => {
    it('requires the rule’s fields', async () => {
      const jo = await seedJobOrder('DISPATCHED', 'REPAIR');
      const res = await move(users.DISPATCH.auth, jo.id, { to: 'FULL_NAP' }).expect(400);
      expect(res.body.message).toBe('Required: napCode, completedAt');
    });

    it('enforces date order on activation and updates the customer', async () => {
      const jo = await seedJobOrder('DISPATCHED', 'ACTIVATION');
      const expectedDispatchId = jo.dispatches[0]?.id;
      await move(users.DISPATCH.auth, jo.id, { to: 'ACTIVATED', ...fullInput(), activatedAt: hours(2).toISOString(), expectedDispatchId }).expect(400);

      const input = fullInput();
      await move(users.DISPATCH.auth, jo.id, { to: 'ACTIVATED', ...input, expectedDispatchId }).expect(200);
      const customer = await prisma.customer.findUniqueOrThrow({ where: { id: customerA } });
      expect(customer).toMatchObject({ status: 'ACTIVE', accountNumber: input.accountNumber, orderNumber: input.orderNumber });
    });

    it('lets only one of two concurrent identical transitions win', async () => {
      const jo = await seedJobOrder('FOR_DISPATCH', 'REPAIR');
      const [a, b] = await Promise.all([
        move(users.DISPATCH.auth, jo.id, { to: 'DISPATCHED', crewId: crewA }),
        move(users.DISPATCH.auth, jo.id, { to: 'DISPATCHED', crewId: crewA }),
      ]);
      expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 409]);
      expect(await prisma.jobOrderStatusHistory.count({ where: { jobOrderId: jo.id } })).toBe(1);
      expect(await prisma.jobOrderDispatch.count({ where: { jobOrderId: jo.id } })).toBe(1);
    });

    it('holds stay inside their queue, are role-checked, logged, and cleared by a transition', async () => {
      const jo = await seedJobOrder('FOR_VERIFICATION', 'ACTIVATION');
      const hold = (auth: string, holdReason: string | null) =>
        http().post(`/job-orders/${jo.id}/hold`).set('Authorization', auth).send({ holdReason, note: 'docs missing' });

      await hold(users.SALES_SUPPORT.auth, 'FOR_PAYMENT').expect(409);
      await hold(users.BC_OFFICER.auth, 'FOR_COMPLIANCE').expect(403);
      await hold(users.SALES_SUPPORT.auth, 'FOR_COMPLIANCE').expect(200);

      const moved = await move(users.SALES_SUPPORT.auth, jo.id, { to: 'FOR_VALIDATION' }).expect(200);
      expect(moved.body.holdReason).toBeNull();
      const history = await prisma.jobOrderStatusHistory.findMany({ where: { jobOrderId: jo.id }, orderBy: { createdAt: 'asc' } });
      expect(history).toMatchObject([
        { fromStatus: 'FOR_VERIFICATION', toStatus: 'FOR_VERIFICATION', toHoldReason: 'FOR_COMPLIANCE' },
        { fromStatus: 'FOR_VERIFICATION', toStatus: 'FOR_VALIDATION', fromHoldReason: 'FOR_COMPLIANCE' },
      ]);
    });

    it('lists the moves the caller may make', async () => {
      const jo = await seedJobOrder('FOR_VALIDATION', 'ACTIVATION');
      const res = await http().get(`/job-orders/${jo.id}/transitions`).set('Authorization', users.SALES_SUPPORT.auth).expect(200);
      expect(res.body.map((t: { to: string }) => t.to).sort()).toEqual(['BLACKLISTED', 'CANCELLED', 'FOR_CONFIRMATION', 'FOR_VERIFICATION']);
      const none = await http().get(`/job-orders/${jo.id}/transitions`).set('Authorization', users.DISPATCH.auth).expect(200);
      expect(none.body).toEqual([]);
    });

    it('puts the same allowed moves on each row of the list', async () => {
      const jo = await seedJobOrder('FOR_VALIDATION', 'ACTIVATION');
      for (const role of ['SALES_SUPPORT', 'VIEWER'] as const) {
        const moves = (await http().get(`/job-orders/${jo.id}/transitions`).set('Authorization', users[role].auth).expect(200)).body;
        const list = (await http().get('/job-orders').query({ status: 'FOR_VALIDATION' }).set('Authorization', users[role].auth).expect(200)).body;
        expect(list.find((r: { id: string }) => r.id === jo.id).allowedMoves).toEqual(moves);
      }
    });
  });

  describe('scoping', () => {
    it('a SALES_AGENT sees only their own job orders; VIEWER can read but not move', async () => {
      const own = await seedJobOrder('FOR_DISPATCH', 'REPAIR');
      const other = await prisma.jobOrder.update({ where: { id: (await seedJobOrder('FOR_DISPATCH', 'REPAIR')).id }, data: { agentId: null } });

      const list = await http().get('/job-orders?limit=200').set('Authorization', users.SALES_AGENT.auth).expect(200);
      const ids = list.body.map((j: { id: string }) => j.id);
      expect(ids).toContain(own.id);
      expect(ids).not.toContain(other.id);
      await http().get(`/job-orders/${other.id}`).set('Authorization', users.SALES_AGENT.auth).expect(404);

      await http().get(`/job-orders/${other.id}`).set('Authorization', users.VIEWER.auth).expect(200);
      await move(users.VIEWER.auth, other.id, { to: 'DISPATCHED' }).expect(403);
    });

    it('counts per status within the caller’s scope and tenant', async () => {
      const countsFor = async (auth: string) =>
        (await http().get('/job-orders/counts').set('Authorization', auth).expect(200)).body as Record<string, number>;
      const [agentBefore, supportBefore, tenantBBefore] = await Promise.all([
        countsFor(users.SALES_AGENT.auth),
        countsFor(users.SALES_SUPPORT.auth),
        countsFor(adminB),
      ]);
      await seedJobOrder('FOR_VALIDATION', 'ACTIVATION');
      const other = await seedJobOrder('FOR_VALIDATION', 'ACTIVATION');
      await prisma.jobOrder.update({ where: { id: other.id }, data: { agentId: null } });
      const deleted = await seedJobOrder('FOR_VALIDATION', 'ACTIVATION');
      await prisma.jobOrder.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });

      const before = (c: Record<string, number>) => c.FOR_VALIDATION ?? 0;
      expect(before(await countsFor(users.SALES_AGENT.auth))).toBe(before(agentBefore) + 1);
      expect(before(await countsFor(users.SALES_SUPPORT.auth))).toBe(before(supportBefore) + 2);
      expect(await countsFor(adminB)).toEqual(tenantBBefore);
    });

    it('isolates tenants on every job order and customer endpoint', async () => {
      const jo = await seedJobOrder('FOR_DISPATCH', 'REPAIR');
      const as = () => http();
      await as().get(`/job-orders/${jo.id}`).set('Authorization', adminB).expect(404);
      await as().get(`/job-orders/${jo.id}/history`).set('Authorization', adminB).expect(404);
      await as().get(`/job-orders/${jo.id}/transitions`).set('Authorization', adminB).expect(404);
      await move(adminB, jo.id, { to: 'DISPATCHED' }).expect(404);
      await as().post(`/job-orders/${jo.id}/hold`).set('Authorization', adminB).send({ holdReason: null }).expect(404);
      const list = await as().get('/job-orders').set('Authorization', adminB).expect(200);
      expect(list.body.map((j: { tenantId: string }) => j.tenantId).every((t: string) => t === tenantB)).toBe(true);

      await as().get(`/customers/${customerA}`).set('Authorization', adminB).expect(404);
      await as().patch(`/customers/${customerA}`).set('Authorization', adminB).send({ firstName: 'X' }).expect(404);
      await as().post('/job-orders').set('Authorization', adminB).send({ type: 'REPAIR', customerId: customerA }).expect(400);
      await as().post('/job-orders').set('Authorization', adminB).send({ type: 'REPAIR', customerId: customerB }).expect(201);
    });
  });
});
