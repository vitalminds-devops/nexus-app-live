import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { onTestFinished } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, deferred, resetDb } from './helpers.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
const DAY = 86_400_000;
// Tenants default to Asia/Manila (UTC+8, no DST).
const manilaDay = (d: Date) => new Date(d.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);

describe('dispatch and field (Phase 3)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let dispatcher: string;
  let support: string;
  let adminB: string;
  let leader: { id: string; auth: string };
  let member: { id: string; auth: string };
  let otherTech: string;
  let techB: string;
  let customer: string;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  beforeEach(async () => {
    await resetDb(prisma);
    const root = await createSuperAdmin(prisma);
    const tenantA = (await createTenant(prisma, root.id)).id;
    const tenantB = (await createTenant(prisma, root.id)).id;
    admin = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'ADMIN' }));
    dispatcher = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'DISPATCH' }));
    support = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_SUPPORT' }));
    adminB = await bearer(app, await createUser(prisma, { tenantId: tenantB, role: 'ADMIN' }));
    const tech = async (tenantId: string) => {
      const u = await createUser(prisma, { tenantId, role: 'TECHNICIAN' });
      return { id: u.id, auth: await bearer(app, u) };
    };
    leader = await tech(tenantA);
    member = await tech(tenantA);
    otherTech = (await tech(tenantA)).auth;
    techB = (await tech(tenantB)).id;
    customer = (await post(admin, '/customers', { firstName: 'Fe', lastName: 'Field' }).expect(201)).body.id;
  });

  const http = () => request(app.getHttpServer());
  const post = (auth: string, url: string, body: object) => http().post(url).set('Authorization', auth).send(body);
  const put = (auth: string, url: string, body: object) => http().put(url).set('Authorization', auth).send(body);
  const newJo = async (type = 'REPAIR') => (await post(dispatcher, '/job-orders', { type, customerId: customer }).expect(201)).body.id as string;
  const crew = async () =>
    (await post(dispatcher, '/crews', { name: `Crew ${Math.random()}`, leaderId: leader.id, memberIds: [member.id] }).expect(201)).body.id as string;
  const move = (id: string, body: object) => post(dispatcher, `/job-orders/${id}/transitions`, body);
  const soon = () => new Date(Date.now() + 60_000).toISOString();
  const get = (url: string, auth = dispatcher) => http().get(url).set('Authorization', auth).expect(200);

  async function overlap(first: ReturnType<typeof put>, second: () => Promise<void>) {
    const entered = deferred<void>();
    const release = deferred<void>();
    const transact = prisma.$transaction.bind(prisma);
    // Pause before taking any locks. On the old path, the stale validation already ran here.
    const transaction = vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (operation, options) => {
      entered.resolve();
      await release.promise;
      return transact(operation, options);
    });
    const pending = Promise.resolve(first);
    try {
      await Promise.race([entered.promise, pending.then(() => { throw new Error('Request ended before reaching its transaction'); })]);
      await second();
    } finally {
      release.resolve();
      await Promise.allSettled([pending]);
      transaction.mockRestore();
    }
    return pending;
  }

  describe('crews', () => {
    it('take only active technicians of the tenant, and are managed by Dispatch', async () => {
      await post(dispatcher, '/crews', { name: 'X', memberIds: [techB] }).expect(400);
      await post(dispatcher, '/crews', { name: 'X', leaderId: (await prisma.user.findFirstOrThrow({ where: { role: 'DISPATCH' } })).id }).expect(400);
      await post(support, '/crews', { name: 'X' }).expect(403);
      const id = await crew();
      const list = await http().get('/crews').set('Authorization', dispatcher).expect(200);
      expect(list.body[0]).toMatchObject({ id, leader: { id: leader.id }, members: [{ user: { id: member.id } }] });
      expect((await http().get('/crews').set('Authorization', adminB).expect(200)).body).toEqual([]);
      await http().patch(`/crews/${id}`).set('Authorization', adminB).send({ name: 'Y' }).expect(404);
    });

    it("counts each crew's dispatches for today's business day, and only its own", async () => {
      const busy = await crew();
      const idle = await crew();
      // Two dispatches today and one in two days: only today's count.
      for (const dispatchedAt of [soon(), soon(), new Date(Date.now() + 2 * DAY).toISOString()]) {
        await move(await newJo(), { to: 'DISPATCHED', dispatchedAt, crewId: busy }).expect(200);
      }
      const load = (body: { id: string; dispatchesToday: number; dispatchesOpenToday: number }[], id: string) => body.find((c) => c.id === id);
      let list = (await get('/crews')).body;
      expect(load(list, busy)).toMatchObject({ dispatchesToday: 2, dispatchesOpenToday: 2 });
      expect(load(list, idle)).toMatchObject({ dispatchesToday: 0, dispatchesOpenToday: 0 });
      // One of today's visits ends: it still counts for the day, but is no longer out.
      const today = await prisma.jobOrderDispatch.findFirstOrThrow({ where: { crewId: busy, dispatchDate: new Date(manilaDay(new Date())) } });
      await prisma.jobOrderDispatch.update({ where: { id: today.id }, data: { endedAt: new Date(), statusAtEnd: 'RESOLVED' } });
      list = (await get('/crews')).body;
      expect(load(list, busy)).toMatchObject({ dispatchesToday: 2, dispatchesOpenToday: 1 });
      // Another tenant never sees the crew, so never its load.
      expect((await get('/crews', adminB)).body).toEqual([]);
    });
  });

  describe('dispatching', () => {
    it.each([
      { name: 'rejects a paused incomplete handoff after rescheduling to today', handoffFirst: false, complete: false },
      { name: 'reschedules to today after the incomplete handoff commits first', handoffFirst: true, complete: false },
      { name: 'accepts a paused complete handoff on the changed effective day', handoffFirst: false, complete: true },
    ])('$name', async ({ handoffFirst, complete }) => {
      vi.setSystemTime(new Date());
      onTestFinished(() => { vi.useRealTimers(); });
      const jo = await newJo();
      const path = `/job-orders/${jo}`;
      const { tenantId } = await prisma.jobOrder.findUniqueOrThrow({ where: { id: jo } });
      const scheduler = await createUser(prisma, { tenantId, role: 'DISPATCH' });
      const schedulerAuth = await bearer(app, scheduler);
      const nextLeader = await createUser(prisma, { tenantId, role: 'TECHNICIAN' });
      const nextMember = await createUser(prisma, { tenantId, role: 'TECHNICIAN' });
      const nextCrewId = (await post(dispatcher, '/crews', {
        name: 'Replacement', leaderId: nextLeader.id, memberIds: [nextMember.id],
      }).expect(201)).body.id;
      const crewId = await crew();
      const future = new Date(Date.now() + 2 * DAY).toISOString();
      const classification = (await post(admin, '/remark-classifications', { name: 'Retained' }).expect(201)).body.id;
      await move(jo, { to: 'DISPATCHED', dispatchedAt: future, crewId, remarks: 'Keep this', remarkClassificationIds: [classification] }).expect(200);
      const [attempt] = (await get(`${path}/dispatches`)).body;
      await http().patch(`/dispatches/${attempt.id}`).set('Authorization', dispatcher).send({ municipalityGroup: 'Calapan' }).expect(200);
      await put(dispatcher, '/dispatches/sequence', { date: manilaDay(new Date(future)), dispatchIds: [attempt.id] }).expect(200);
      await http().patch(`/remark-classifications/${classification}`).set('Authorization', admin).send({ isActive: false }).expect(200);
      const history = (await get(`${path}/history`)).body;
      const dispatchedAt = new Date().toISOString();
      const reschedule = () => put(schedulerAuth, `${path}/dispatch`, { expectedDispatchId: attempt.id, dispatchedAt, crewId });
      const handoff = () => put(dispatcher, `${path}/dispatch`, { expectedDispatchId: attempt.id, ...(complete ? { crewId: nextCrewId } : {}) });
      if (handoffFirst) {
        const result = await overlap(reschedule(), async () => {
          await handoff().expect(200);
          expect((await get(`${path}/dispatches`)).body[0]).toMatchObject({ id: attempt.id, dispatchedAt: future, crewId: null, members: [] });
        });
        expect(result.status).toBe(200);
      } else {
        const readState = async () => ({ order: (await get(path)).body, attempts: (await get(`${path}/dispatches`)).body });
        let rescheduled: Awaited<ReturnType<typeof readState>> | undefined;
        const result = await overlap(handoff(), async () => {
          await reschedule().expect(200);
          rescheduled = await readState();
        });
        expect(result.status).toBe(complete ? 200 : 400);
        if (!complete) {
          expect(result.body.message).toMatch(/crew with a leader and members is required/i);
          expect(await readState()).toEqual(rescheduled);
        }
      }

      const day = manilaDay(new Date(dispatchedAt));
      const actorId = complete ? attempt.updatedById : scheduler.id;
      const [row] = (await get(`${path}/dispatches`)).body;
      expect(row).toMatchObject({
        id: attempt.id, createdById: attempt.createdById, updatedById: actorId, statusAtEnd: null,
        dispatchedAt, dispatchDate: `${day}T00:00:00.000Z`, municipalityGroup: 'Calapan', sequence: 1, remarks: 'Keep this',
        crewId: complete ? nextCrewId : crewId, leaderId: complete ? nextLeader.id : leader.id,
        members: [{ userId: complete ? nextMember.id : member.id }],
        remarkClassifications: [{ classification: { id: classification } }],
      });
      expect((await get(path)).body).toMatchObject({ dispatchedAt, updatedById: actorId, status: 'DISPATCHED' });
      expect((await get(`${path}/history`)).body).toEqual(history);
      expect((await get(`/dispatches?date=${day}`)).body.map((entry: { id: string }) => entry.id)).toEqual([attempt.id]);
      expect((await get(`/dispatches?date=${manilaDay(new Date(future))}`)).body).toEqual([]);
      for (const [auth, visible] of [
        [leader.auth, !complete], [member.auth, !complete],
        [await bearer(app, nextLeader), complete], [await bearer(app, nextMember), complete],
      ] as const) {
        const today = (await get('/technician/today', auth)).body;
        expect(today.map((entry: { jobOrderId: string }) => entry.jobOrderId)).toEqual(visible ? [jo] : []);
      }
    });

    it('rejects a paused edit if its dispatch attempt is replaced', async () => {
      const jo = await newJo();
      const path = `/job-orders/${jo}`;
      const crewId = await crew();
      await move(jo, { to: 'DISPATCHED', crewId }).expect(200);
      const snapshot = async () => ({
        order: (await get(path)).body, history: (await get(`${path}/history`)).body, attempts: (await get(`${path}/dispatches`)).body,
      });
      const [attempt] = (await snapshot()).attempts;
      const future = new Date(Date.now() + 2 * DAY).toISOString();
      let replacement: Awaited<ReturnType<typeof snapshot>> | undefined;
      const result = await overlap(put(dispatcher, `${path}/dispatch`, {
        expectedDispatchId: attempt.id, dispatchedAt: future, remarks: 'Stale edit',
      }), async () => {
        await move(jo, { to: 'PENDING', completedAt: soon(), expectedDispatchId: attempt.id }).expect(200);
        await move(jo, { to: 'FOR_DISPATCH', installationSchedule: future }).expect(200);
        await move(jo, { to: 'DISPATCHED', crewId }).expect(200);
        replacement = await snapshot();
      });
      expect(result.status).toBe(409);
      expect(result.body.message).toMatch(/dispatch attempt changed/i);
      const current = await snapshot();
      expect(current).toEqual(replacement);
      expect(current.attempts).toMatchObject([{ id: attempt.id, statusAtEnd: 'PENDING' }, { crewId, statusAtEnd: null }]);
      expect(current.attempts[1].id).not.toBe(attempt.id);
    });

    it.each([true, false])('rejects a paused outcome after attempt replacement (same timestamp: %s)', async (sameTimestamp) => {
      // Keep both nearby timestamps on the same tenant day throughout the visibility assertions.
      vi.setSystemTime(Math.floor(Date.now() / 1000) * 1000);
      onTestFinished(() => { vi.useRealTimers(); });
      const jo = await newJo();
      const path = `/job-orders/${jo}`;
      const crewId = await crew();
      const dispatchedAt = new Date().toISOString();
      const { tenantId } = await prisma.jobOrder.findUniqueOrThrow({ where: { id: jo } });
      const replacer = await createUser(prisma, { tenantId, role: 'DISPATCH' });
      const replacerAuth = await bearer(app, replacer);
      const nextLeader = await createUser(prisma, { tenantId, role: 'TECHNICIAN' });
      const nextMember = await createUser(prisma, { tenantId, role: 'TECHNICIAN' });
      const nextCrewId = (await post(dispatcher, '/crews', {
        name: 'Replacement crew', leaderId: nextLeader.id, memberIds: [nextMember.id],
      }).expect(201)).body.id;
      await move(jo, { to: 'DISPATCHED', crewId, dispatchedAt }).expect(200);
      const snapshot = async () => ({
        order: (await get(path)).body, history: (await get(`${path}/history`)).body, attempts: (await get(`${path}/dispatches`)).body,
      });
      const [attempt] = (await snapshot()).attempts;
      const outcome = { to: 'PENDING', completedAt: soon(), expectedDispatchId: attempt.id };
      const replaceAt = sameTimestamp ? dispatchedAt : new Date(Date.parse(dispatchedAt) + 1).toISOString();
      let replacement: Awaited<ReturnType<typeof snapshot>> | undefined;
      const moveReplacement = (body: object) => post(replacerAuth, `${path}/transitions`, body);
      const result = await overlap(move(jo, outcome), async () => {
        await moveReplacement({ to: 'RESCHEDULED', note: 'Replace the attempt', expectedDispatchId: attempt.id }).expect(200);
        await moveReplacement({ to: 'FOR_DISPATCH', installationSchedule: soon() }).expect(200);
        await moveReplacement({ to: 'DISPATCHED', crewId: nextCrewId, dispatchedAt: replaceAt }).expect(200);
        replacement = await snapshot();
      });
      expect(result.status).toBe(409);
      await move(jo, outcome).expect(409);
      await move(jo, { to: 'PENDING', completedAt: soon() }).expect(400);
      const current = await snapshot();
      expect(current).toEqual(replacement);
      expect(current.order).toMatchObject({ status: 'DISPATCHED', dispatchedAt: replaceAt, completedAt: null });
      expect(current.attempts).toMatchObject([
        { id: attempt.id, statusAtEnd: 'RESCHEDULED', updatedById: replacer.id },
        { dispatchedAt: replaceAt, dispatchDate: `${manilaDay(new Date(replaceAt))}T00:00:00.000Z`, crewId: nextCrewId, leaderId: nextLeader.id,
          members: [{ userId: nextMember.id }], statusAtEnd: null, endedAt: null, createdById: replacer.id },
      ]);
      expect(current.attempts[1].id).not.toBe(attempt.id);
      for (const [auth, id, statusAtEnd] of [
        [leader.auth, attempt.id, 'RESCHEDULED'], [await bearer(app, nextLeader), current.attempts[1].id, null],
      ] as const) {
        expect((await get('/technician/today', auth)).body).toEqual([expect.objectContaining({ id, statusAtEnd })]);
      }
      expect(current.history.map(({ toStatus, createdById }: { toStatus: string; createdById: string }) =>
        [toStatus, createdById])).toEqual([
        ['FOR_DISPATCH', attempt.createdById], ['DISPATCHED', attempt.createdById],
        ['RESCHEDULED', replacer.id], ['FOR_DISPATCH', replacer.id], ['DISPATCHED', replacer.id],
      ]);
    });

    it('rejects a queued reschedule after the intended outcome closes the attempt', async () => {
      const jo = await newJo();
      const path = `/job-orders/${jo}`;
      const crewId = await crew();
      const dispatched = (await move(jo, { to: 'DISPATCHED', crewId }).expect(200)).body;
      const expectedDispatchId = dispatched.openDispatchId;
      const completedAt = soon();
      let history: unknown;
      const result = await overlap(put(dispatcher, `${path}/dispatch`, {
        expectedDispatchId, crewId, dispatchedAt: new Date(Date.now() + DAY * 2).toISOString(),
      }), async () => {
        await move(jo, { to: 'PENDING', completedAt, expectedDispatchId, note: 'First outcome' }).expect(200);
        history = (await get(`${path}/history`)).body;
      });
      expect(result.status).toBe(409);
      expect((await get(path)).body).toMatchObject({ status: 'PENDING', completedAt, openDispatchId: null });
      expect((await get(`${path}/dispatches`)).body).toEqual([expect.objectContaining({
        id: expectedDispatchId, crewId, leaderId: leader.id, dispatchedAt: dispatched.dispatchedAt, statusAtEnd: 'PENDING', endedAt: completedAt,
      })]);
      const saved = (await get(`${path}/history`)).body;
      expect(saved).toEqual(history);
      expect(saved).toHaveLength(3);
      expect(saved[2]).toMatchObject({ fromStatus: 'DISPATCHED', toStatus: 'PENDING', note: 'First outcome', createdById: dispatched.updatedById });
    });

    it('rejects a field outcome validated before the attempt was rescheduled', async () => {
      const jo = await newJo();
      const path = `/job-orders/${jo}`;
      const crewId = await crew();
      await move(jo, { to: 'DISPATCHED', crewId }).expect(200);
      const history = (await get(`${path}/history`)).body;
      const [attempt] = (await get(`${path}/dispatches`)).body;
      const future = new Date(Date.now() + 2 * DAY).toISOString();
      let rescheduled: unknown;
      const result = await overlap(move(jo, { to: 'PENDING', completedAt: soon(), expectedDispatchId: attempt.id }), async () => {
        await put(dispatcher, `${path}/dispatch`, { expectedDispatchId: attempt.id, dispatchedAt: future, crewId }).expect(200);
        rescheduled = (await get(`${path}/dispatches`)).body;
      });
      expect(result.status).toBe(409);
      expect((await get(path)).body).toMatchObject({ status: 'DISPATCHED', dispatchedAt: future, completedAt: null });
      expect((await get(`${path}/history`)).body).toEqual(history);
      expect((await get(`${path}/dispatches`)).body).toEqual(rescheduled);
    });

    it('keeps the recorded board day after the tenant timezone changes', async () => {
      const jo = await newJo();
      const crewId = await crew();
      const dispatchedAt = new Date(Date.now() + 2 * DAY);
      dispatchedAt.setUTCHours(20, 0, 0, 0);
      await move(jo, { to: 'DISPATCHED', crewId, dispatchedAt }).expect(200);
      const { tenantId } = await prisma.jobOrder.findUniqueOrThrow({ where: { id: jo } });
      await prisma.tenant.update({ where: { id: tenantId }, data: { timezone: 'UTC' } });
      const updated = (await put(dispatcher, `/job-orders/${jo}/dispatch`, { crewId }).expect(200)).body;
      expect(updated.dispatchedAt).toBe(dispatchedAt.toISOString());
      expect(updated.dispatchDate.slice(0, 10)).toBe(manilaDay(dispatchedAt));
    });

    it('hands off the open attempt without losing its board or remark data', async () => {
      const jo = await newJo('VISIT');
      const { tenantId } = await prisma.jobOrder.findUniqueOrThrow({ where: { id: jo } });
      const [nextLeader, nextMember, driver] = await Promise.all(
        Array.from({ length: 3 }, () => createUser(prisma, { tenantId, role: 'TECHNICIAN' })),
      );
      const nextCrew = (await post(dispatcher, '/crews', {
        name: 'Replacement crew', leaderId: nextLeader.id, memberIds: [nextMember.id], driverId: driver.id,
      }).expect(201)).body.id;
      const classification = (await post(admin, '/remark-classifications', { name: 'Keep this classification' }).expect(201)).body.id;
      await move(jo, { to: 'DISPATCHED', crewId: await crew(), remarks: 'Use side gate', remarkClassificationIds: [classification] }).expect(200);
      const attempts = async () => (await http().get(`/job-orders/${jo}/dispatches`).set('Authorization', dispatcher).expect(200)).body;
      const [initial] = await attempts();
      await http().patch(`/dispatches/${initial.id}`).set('Authorization', dispatcher).send({ municipalityGroup: 'Calapan' }).expect(200);
      const date = initial.dispatchDate.slice(0, 10);
      await put(dispatcher, '/dispatches/sequence', { date, dispatchIds: [initial.id] }).expect(200);
      await http().patch(`/remark-classifications/${classification}`).set('Authorization', admin).send({ isActive: false }).expect(200);

      const change = () => put(dispatcher, `/job-orders/${jo}/dispatch`, { crewId: nextCrew });
      await change().expect(200);
      expect(await attempts()).toEqual([expect.objectContaining({
        id: initial.id, dispatchedAt: initial.dispatchedAt, dispatchDate: initial.dispatchDate,
        municipalityGroup: 'Calapan', sequence: 1, remarks: 'Use side gate', statusAtEnd: null,
        crewId: nextCrew, leaderId: nextLeader.id, driverId: driver.id, members: [expect.objectContaining({ userId: nextMember.id })],
        remarkClassifications: [expect.objectContaining({ classification: expect.objectContaining({ id: classification }) })],
      })]);
      for (const [auth, visible] of [
        [leader.auth, false], [member.auth, false], [await bearer(app, driver), false],
        [await bearer(app, nextLeader), true], [await bearer(app, nextMember), true],
      ] as const) {
        const today = (await http().get('/technician/today').set('Authorization', auth).expect(200)).body;
        expect(today.map((row: { jobOrderId: string }) => row.jobOrderId)).toEqual(visible ? [jo] : []);
      }

      await put(dispatcher, `/job-orders/${jo}/dispatch`, { crewId: nextCrew, remarks: null, remarkClassificationIds: [] }).expect(200);
      expect((await attempts())[0]).toMatchObject({ remarks: null, remarkClassifications: [] });
      await move(jo, { to: 'RESOLVED', accountNumber: 'ACC-HANDOFF', expectedDispatchId: initial.id }).expect(200);
      const closed = await attempts();
      expect(closed).toEqual([expect.objectContaining({ id: initial.id, statusAtEnd: 'RESOLVED' })]);
      await change().expect(409);
      expect(await attempts()).toEqual(closed);
    });

    it('needs a crew for today, not for a future day, and keeps one row per attempt', async () => {
      const jo = await newJo();
      const res = await move(jo, { to: 'DISPATCHED' }).expect(400);
      expect(res.body.message).toMatch(/crew/);

      // Future day: no crew yet. The crew is added later on the same (open) row.
      const future = new Date(Date.now() + 2 * DAY).toISOString();
      await move(jo, { to: 'DISPATCHED', dispatchedAt: future }).expect(200);
      const crewId = await crew();
      await put(dispatcher, `/job-orders/${jo}/dispatch`, { crewId }).expect(200);
      let rows = (await http().get(`/job-orders/${jo}/dispatches`).set('Authorization', dispatcher).expect(200)).body;
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ crewId, leaderId: leader.id, statusAtEnd: null, members: [{ userId: member.id }] });
      const firstAttemptId = rows[0].id;

      // Field result closes the attempt; a new dispatch opens a second row, the first is kept.
      const completedAt = new Date(Date.now() + 3 * DAY).toISOString();
      await move(jo, { to: 'PENDING', completedAt, expectedDispatchId: firstAttemptId }).expect(200);
      await move(jo, { to: 'FOR_DISPATCH', installationSchedule: future }).expect(200);
      await move(jo, { to: 'DISPATCHED', crewId }).expect(200);
      rows = (await http().get(`/job-orders/${jo}/dispatches`).set('Authorization', dispatcher).expect(200)).body;
      expect(rows.map((r: { statusAtEnd: string | null }) => r.statusAtEnd)).toEqual(['PENDING', null]);
      await put(dispatcher, `/job-orders/${jo}/dispatch`, { crewId, expectedDispatchId: firstAttemptId, remarks: 'Stale edit' }).expect(409);
      expect((await http().get(`/job-orders/${jo}/dispatches`).set('Authorization', dispatcher).expect(200)).body).toEqual(rows);
    });

    it('rejects crews of another tenant and unknown classifications', async () => {
      const jo = await newJo();
      await move(jo, { to: 'DISPATCHED', crewId: await crew(), memberIds: [techB] }).expect(400);
      const foreign = (await post(adminB, '/remark-classifications', { name: 'B' }).expect(201)).body.id;
      await move(jo, { to: 'DISPATCHED', crewId: await crew(), remarkClassificationIds: [foreign] }).expect(400);

      const parent = (await post(admin, '/remark-classifications', { name: 'No signal' }).expect(201)).body.id;
      const sub = (await post(admin, '/remark-classifications', { name: 'LOS red', parentId: parent }).expect(201)).body.id;
      await post(admin, '/remark-classifications', { name: 'no signal' }).expect(409);
      await post(admin, '/remark-classifications', { name: 'Deeper', parentId: sub }).expect(400);
      await move(jo, { to: 'DISPATCHED', crewId: await crew(), remarkClassificationIds: [parent, sub] }).expect(200);
      const [row] = (await http().get(`/job-orders/${jo}/dispatches`).set('Authorization', dispatcher)).body;
      expect(row.remarkClassifications).toHaveLength(2);
    });

    it('takes the members and driver picked for this dispatch; a null driver means none', async () => {
      const jo = await newJo();
      const crewId = (await post(dispatcher, '/crews', { name: `Crew ${Math.random()}`, leaderId: leader.id, driverId: member.id, memberIds: [member.id] }).expect(201)).body.id;
      await move(jo, { to: 'DISPATCHED', crewId, memberIds: [member.id], driverId: null }).expect(200);
      let [row] = (await http().get(`/job-orders/${jo}/dispatches`).set('Authorization', dispatcher)).body;
      expect(row).toMatchObject({ leaderId: leader.id, driverId: null, members: [{ userId: member.id }] });

      await put(dispatcher, `/job-orders/${jo}/dispatch`, { crewId, memberIds: [member.id] }).expect(200);
      [row] = (await http().get(`/job-orders/${jo}/dispatches`).set('Authorization', dispatcher)).body;
      expect(row.driverId).toBe(member.id);
    });
  });

  describe('technicians', () => {
    it('see the job orders they went out on, and today’s list', async () => {
      const jo = await newJo();
      await move(jo, { to: 'DISPATCHED', crewId: await crew() }).expect(200);

      await http().get(`/job-orders/${jo}`).set('Authorization', leader.auth).expect(200);
      await http().get(`/job-orders/${jo}`).set('Authorization', member.auth).expect(200);
      await http().get(`/job-orders/${jo}`).set('Authorization', otherTech).expect(404);
      expect((await http().get('/job-orders').set('Authorization', otherTech).expect(200)).body).toEqual([]);

      const today = (await http().get('/technician/today').set('Authorization', member.auth).expect(200)).body;
      expect(today.map((r: { jobOrderId: string }) => r.jobOrderId)).toEqual([jo]);
      expect(today[0].jobOrder.customer).toMatchObject({ firstName: 'Fe' });
      expect((await http().get('/technician/today').set('Authorization', otherTech).expect(200)).body).toEqual([]);
      // No status changes from technicians (0002).
      await move(jo, { to: 'PENDING', completedAt: soon() }).set('Authorization', leader.auth).expect(403);
    });
  });

  describe('monitoring board', () => {
    it('rejects different spellings of the same dispatch ID in one sequence', async () => {
      const jo = await newJo();
      const dispatchedAt = new Date(Date.now() + 2 * DAY);
      await move(jo, { to: 'DISPATCHED', dispatchedAt }).expect(200);
      const id = '2aa05a45-7eb3-4011-85f8-e63e131618f7';
      const row = await prisma.jobOrderDispatch.findFirstOrThrow({ where: { jobOrderId: jo } });
      await prisma.jobOrderDispatch.update({ where: { id: row.id }, data: { id } });
      const date = manilaDay(dispatchedAt);
      const url = `/dispatches?date=${date}`;
      const before = (await get(url)).body;
      await put(dispatcher, '/dispatches/sequence', { date, dispatchIds: [id, id.toUpperCase()] }).expect(400);
      expect((await get(url)).body).toEqual(before);
    });

    it('rolls back a paused sequence write when a dispatch moves to another day', async () => {
      const crewId = await crew();
      const dispatchedAt = new Date(Date.now() + 2 * DAY);
      for (const jo of [await newJo(), await newJo()]) await move(jo, { to: 'DISPATCHED', dispatchedAt, crewId }).expect(200);
      const date = manilaDay(dispatchedAt);
      const board = async (day: string) => (await get(`/dispatches?date=${day}`)).body;
      const [stay, moved] = [...await board(date)].sort((a, b) => a.id.localeCompare(b.id));
      const future = new Date(dispatchedAt.getTime() + DAY);
      const futureDay = manilaDay(future);
      let before: unknown;
      const result = await overlap(put(dispatcher, '/dispatches/sequence', { date, dispatchIds: [stay.id, moved.id] }), async () => {
        await put(dispatcher, `/job-orders/${moved.jobOrderId}/dispatch`, { expectedDispatchId: moved.id, crewId, dispatchedAt: future }).expect(200);
        before = [await board(date), await board(futureDay)];
      });
      expect(result.status).toBe(400);
      expect(await board(date)).toMatchObject([{ id: stay.id, sequence: null }]);
      expect(await board(futureDay)).toMatchObject([{ id: moved.id, sequence: null }]);
      expect([await board(date), await board(futureDay)]).toEqual(before);
    });

    it('orders a day by sequence and municipality group, within the tenant', async () => {
      const crewId = await crew();
      const [a, b] = [await newJo(), await newJo()];
      await move(a, { to: 'DISPATCHED', crewId }).expect(200);
      await move(b, { to: 'DISPATCHED', crewId }).expect(200);
      const date = manilaDay(new Date());
      const board = async (auth = dispatcher) => (await http().get(`/dispatches?date=${date}`).set('Authorization', auth).expect(200)).body;
      const [ra, rb] = (await board()).map((r: { id: string }) => r.id);

      await put(dispatcher, '/dispatches/sequence', { date, dispatchIds: [rb, ra] }).expect(200);
      expect((await board()).map((r: { id: string }) => r.id)).toEqual([rb, ra]);
      await http().patch(`/dispatches/${ra}`).set('Authorization', dispatcher).send({ municipalityGroup: 'A-Calapan' }).expect(200);
      expect((await board()).map((r: { id: string }) => r.id)).toEqual([ra, rb]);

      await put(dispatcher, '/dispatches/sequence', { date: '2000-01-01', dispatchIds: [ra] }).expect(400);
      await put(adminB, '/dispatches/sequence', { date, dispatchIds: [ra] }).expect(400);
      await put(support, '/dispatches/sequence', { date, dispatchIds: [ra] }).expect(403);
      expect(await board(adminB)).toEqual([]);
      expect(await board(otherTech)).toEqual([]);
      expect(await board(leader.auth)).toHaveLength(2);
    });
  });

  describe('field records', () => {
    it('logs contact attempts with the session user as author', async () => {
      const jo = await newJo();
      const startedAt = new Date().toISOString();
      const res = await post(dispatcher, `/job-orders/${jo}/contact-attempts`, { callStatus: 'BUSY_TONE', startedAt, userId: 'x' }).expect(400);
      expect(res.body.message.join()).toMatch(/userId should not exist/);
      const ok = await post(dispatcher, `/job-orders/${jo}/contact-attempts`, { callStatus: 'BUSY_TONE', startedAt }).expect(201);
      expect(ok.body.createdById).toBe((await prisma.user.findFirstOrThrow({ where: { role: 'DISPATCH' } })).id);
      await post(support, `/job-orders/${jo}/contact-attempts`, { callStatus: 'CONTACTED', startedAt }).expect(403);
      await post(dispatcher, `/job-orders/${jo}/contact-attempts`, { callStatus: 'CONTACTED', startedAt, endedAt: '2000-01-01' }).expect(400);
      await post(adminB, `/job-orders/${jo}/contact-attempts`, { callStatus: 'CONTACTED', startedAt }).expect(404);
      expect((await http().get(`/job-orders/${jo}/contact-attempts`).set('Authorization', support).expect(200)).body).toHaveLength(1);
    });

    it('requires substandard items for a substandard FOC install', async () => {
      const plan = (await post(admin, '/plans', { family: 'F', name: 'P' }).expect(201)).body.id;
      const salesSourceId = (await post(admin, '/sales-sources', { name: 'Walk-in' }).expect(201)).body.id;
      const instant = { type: 'ACTIVATION', customerId: customer, instantInstall: true, planId: plan, installationType: 'New', salesSourceId };
      const jo = (await post(dispatcher, '/job-orders', instant).expect(201)).body.id;
      const dispatched = await move(jo, { to: 'DISPATCHED', crewId: await crew() }).expect(200);
      const body = { to: 'FOC_INSTALLED', completedAt: soon(), planId: plan, qualityEvaluation: 'SUBSTANDARD', expectedDispatchId: dispatched.body.openDispatchId };
      await move(jo, body).expect(400);
      const res = await move(jo, { ...body, qualityItems: ['Loose drop wire'] }).expect(200);
      expect(res.body.qualityItems).toEqual(['Loose drop wire']);
    });

    it('stores JO attachments privately, in the JO’s scope', async () => {
      const jo = await newJo();
      const file = (await http().post(`/job-orders/${jo}/attachments`).set('Authorization', dispatcher).attach('file', PNG, 'site.png').expect(201)).body;
      const res = await http().get(`/job-orders/${jo}/attachments/${file.id}`).set('Authorization', admin).buffer(true).expect(200);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      await http().get(`/job-orders/${jo}/attachments/${file.id}`).set('Authorization', adminB).expect(404);
      await http().get(`/job-orders/${jo}/attachments/${file.id}`).set('Authorization', otherTech).expect(404);
      await http().post(`/job-orders/${jo}/attachments`).set('Authorization', dispatcher).attach('file', Buffer.from('MZ not an image'), 'x.png').expect(400);
    });

    it('lets the crew upload field evidence to the job orders they went out on, and nothing more', async () => {
      const jo = await newJo();
      const upload = (auth: string, url = `/technician/job-orders/${jo}/attachments`) => http().post(url).set('Authorization', auth).attach('file', PNG, 'site.png');
      // Not dispatched yet: not in the technician's scope.
      await upload(leader.auth).expect(404);
      await move(jo, { to: 'DISPATCHED', crewId: await crew() }).expect(200);
      const file = (await upload(member.auth).expect(201)).body;
      expect(await prisma.file.findUniqueOrThrow({ where: { id: file.id } })).toMatchObject({ ownerType: 'JOB_ORDER', ownerId: jo, kind: 'JO_EVIDENCE' });
      await http().get(`/job-orders/${jo}/attachments/${file.id}`).set('Authorization', leader.auth).expect(200);
      await upload(otherTech).expect(404);
      // Staff keep their own route; the technician route is technicians only, and they can't remove files.
      await upload(dispatcher).expect(403);
      await upload(leader.auth, `/job-orders/${jo}/attachments`).expect(403);
      await http().delete(`/job-orders/${jo}/attachments/${file.id}`).set('Authorization', member.auth).expect(403);
    });

    it('keeps one pull-out record, on pull-out job orders only', async () => {
      await put(dispatcher, `/job-orders/${await newJo()}/modem-pull-out`, { serialNumber: 'S1' }).expect(409);
      const jo = await newJo('MODEM_PULL_OUT');
      const empty = await http().get(`/job-orders/${jo}/modem-pull-out`).set('Authorization', dispatcher).expect(200);
      expect(empty.body).toBeNull();
      await put(dispatcher, `/job-orders/${jo}/modem-pull-out`, { serialNumber: 'S1' }).expect(200);
      await put(dispatcher, `/job-orders/${jo}/modem-pull-out`, { modemCondition: 'Defective' }).expect(200);
      const rec = (await http().get(`/job-orders/${jo}/modem-pull-out`).set('Authorization', dispatcher).expect(200)).body;
      expect(rec).toMatchObject({ serialNumber: 'S1', modemCondition: 'Defective' });
      expect(await prisma.modemPullOut.count()).toBe(1);
    });
  });
});
