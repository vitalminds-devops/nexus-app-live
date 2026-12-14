import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { businessDay } from '../src/job-orders/numbers.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';

const DAY = '2026-12-14';
type JobOrderStatus = 'DISPATCHED' | 'FOC_INSTALLED' | 'ACTIVATED' | 'RESOLVED' | 'PENDING' | 'CANCELLED' | 'RESCHEDULED';

describe('VeriFi dispatch list and opening a job (M4)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  interface Tenant {
    id: string;
    auth: Record<'admin' | 'dispatch' | 'leader' | 'member' | 'driver' | 'other', string>;
    ids: Record<'admin' | 'dispatch' | 'leader' | 'member' | 'driver' | 'other', string>;
    customerId: string;
  }
  let a: Tenant;
  let b: Tenant;

  async function tenant(rootId: string): Promise<Tenant> {
    const id = (await createTenant(prisma, rootId)).id;
    const roles = { admin: 'ADMIN', dispatch: 'DISPATCH', leader: 'TECHNICIAN', member: 'TECHNICIAN', driver: 'TECHNICIAN', other: 'TECHNICIAN' } as const;
    const users: Record<string, Awaited<ReturnType<typeof createUser>>> = Object.fromEntries(
      await Promise.all(Object.entries(roles).map(async ([k, role]) => [k, await createUser(prisma, { tenantId: id, role })])),
    );
    const auth = Object.fromEntries(await Promise.all(Object.entries(users).map(async ([k, u]) => [k, await bearer(app, u)]))) as Tenant['auth'];
    const ids = Object.fromEntries(Object.entries(users).map(([k, u]) => [k, u.id])) as Tenant['ids'];
    const customerId = (await http().post('/customers').set('Authorization', auth.admin).send({ firstName: 'Fe', lastName: 'Field' }).expect(201)).body.id;
    return { id, auth, ids, customerId };
  }

  /** A job order of the given type, made through the API, with a dispatch row on `day` for the tenant's first crew. */
  async function dispatched(t: Tenant, opts: { type?: 'ACTIVATION' | 'REPAIR' | 'VISIT'; end?: JobOrderStatus; day?: string; leader?: string; group?: string | null; sequence?: number | null; at?: Date } = {}) {
    const jo = (await http().post('/job-orders').set('Authorization', t.auth.dispatch).send({ customerId: t.customerId, type: 'REPAIR' }).expect(201)).body;
    if (opts.type && opts.type !== 'REPAIR') await prisma.jobOrder.update({ where: { id: jo.id }, data: { type: opts.type } });
    const leader = opts.leader ?? t.ids.leader;
    await prisma.jobOrderDispatch.create({
      data: {
        tenantId: t.id,
        jobOrderId: jo.id,
        dispatchDate: new Date(opts.day ?? DAY),
        dispatchedAt: opts.at ?? new Date(),
        leaderId: leader,
        driverId: t.ids.driver,
        municipalityGroup: opts.group ?? null,
        sequence: opts.sequence ?? null,
        statusAtEnd: opts.end && opts.end !== 'DISPATCHED' ? opts.end : null,
        createdById: t.ids.dispatch,
        updatedById: t.ids.dispatch,
        members: leader === t.ids.leader ? { create: [{ userId: t.ids.member }] } : undefined,
      },
    });
    return jo.id as string;
  }

  const list = (auth: string, query = `date=${DAY}`) => http().get(`/verifi/dispatches?${query}`).set('Authorization', auth);
  const open = (auth: string, jobOrderId: string) => http().post(`/verifi/job-orders/${jobOrderId}/open`).set('Authorization', auth);
  const listed = async (auth: string, query?: string) => (await list(auth, query).expect(200)).body.rows.map((r: { jobOrder: { id: string } }) => r.jobOrder.id);

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await resetDb(prisma);
    const root = await createSuperAdmin(prisma);
    a = await tenant(root.id);
    b = await tenant(root.id);
  });

  describe('dispatch list', () => {
    it('lists open, FOC Installed, Activated and Resolved dispatches of Activation and Repair job orders for the day', async () => {
      const shown = [
        await dispatched(a, { type: 'ACTIVATION' }),
        await dispatched(a, { type: 'ACTIVATION', end: 'FOC_INSTALLED' }),
        await dispatched(a, { type: 'ACTIVATION', end: 'ACTIVATED' }),
        await dispatched(a, { type: 'REPAIR', end: 'RESOLVED' }),
      ];
      const hidden = [
        await dispatched(a, { end: 'PENDING' }),
        await dispatched(a, { end: 'CANCELLED' }),
        await dispatched(a, { end: 'RESCHEDULED' }),
        await dispatched(a, { type: 'VISIT' }),
        await dispatched(a, { day: '2026-12-13' }),
        await dispatched(b),
      ];
      const deleted = await dispatched(a);
      await prisma.jobOrder.update({ where: { id: deleted }, data: { deletedAt: new Date() } });

      const rows = await listed(a.auth.admin);
      expect(rows.sort()).toEqual([...shown].sort());
      for (const id of [...hidden, deleted]) expect(rows).not.toContain(id);

      const res = (await list(a.auth.admin).expect(200)).body;
      expect(res).toMatchObject({ date: DAY, page: 1, pageSize: 15, total: 4 });
      expect(res.rows.find((r: { jobOrder: { id: string } }) => r.jobOrder.id === shown[1])).toMatchObject({
        dispatchDate: DAY,
        dispatchStatus: 'FOC_INSTALLED',
        jobOrder: { type: 'ACTIVATION', customerName: 'Fe Field' },
        leader: 'Test User',
        members: ['Test User'],
        verifiJob: null,
        sar: null,
      });
    });

    it("shows a technician only dispatches they lead or are a member of; a driver alone sees none; admins see every team's", async () => {
      const mine = await dispatched(a);
      const theirs = await dispatched(a, { leader: a.ids.other });
      expect(await listed(a.auth.leader)).toEqual([mine]);
      expect(await listed(a.auth.member)).toEqual([mine]);
      expect(await listed(a.auth.driver)).toEqual([]);
      expect(await listed(a.auth.other)).toEqual([theirs]);
      expect((await listed(a.auth.dispatch)).sort()).toEqual([mine, theirs].sort());
      expect(await listed(b.auth.admin)).toEqual([]);
    });

    it('orders by the dispatch board (group, then sequence, nulls last), then dispatch time and id', async () => {
      const t = (m: number) => new Date(Date.UTC(2026, 11, 14, 0, m));
      const noGroup = await dispatched(a, { group: null, sequence: 1, at: t(1) });
      const second = await dispatched(a, { group: 'Calapan', sequence: 2, at: t(2) });
      const unsequenced = await dispatched(a, { group: 'Calapan', sequence: null, at: t(3) });
      const first = await dispatched(a, { group: 'Calapan', sequence: 1, at: t(4) });
      const later = await dispatched(a, { group: 'Calapan', sequence: null, at: t(5) });
      expect(await listed(a.auth.admin)).toEqual([first, second, unsequenced, later, noGroup]);
    });

    it('pages 15 at a time', async () => {
      for (let i = 0; i < 16; i++) await dispatched(a, { sequence: i });
      expect((await list(a.auth.admin).expect(200)).body).toMatchObject({ total: 16, rows: expect.any(Array) });
      expect((await list(a.auth.admin, `date=${DAY}&page=1`).expect(200)).body.rows).toHaveLength(15);
      expect((await list(a.auth.admin, `date=${DAY}&page=2`).expect(200)).body.rows).toHaveLength(1);
      await list(a.auth.admin, 'page=0').expect(400);
      await list(a.auth.admin, 'date=14-12-2026').expect(400);
    });

    it("defaults to today in the tenant's timezone and is never cached", async () => {
      const { timezone } = await prisma.tenant.findUniqueOrThrow({ where: { id: a.id } });
      const today = businessDay(new Date(), timezone);
      const id = await dispatched(a, { day: today });
      const res = await list(a.auth.leader, '').expect(200).expect('Cache-Control', 'private, no-store');
      expect(res.body.date).toBe(today);
      expect(res.body.rows.map((r: { jobOrder: { id: string } }) => r.jobOrder.id)).toEqual([id]);
    });
  });

  describe('opening a job', () => {
    it('creates the VeriFi job on the first open by an assigned technician and returns the same job after', async () => {
      const jo = await dispatched(a, { type: 'REPAIR' });
      const first = (await open(a.auth.leader, jo).expect(200)).body;
      expect(first).toEqual({ id: expect.any(String) });
      expect((await open(a.auth.member, jo).expect(200)).body).toEqual(first);
      expect((await open(a.auth.leader, jo).expect(200)).body).toEqual(first);
      expect(await prisma.verifiJob.count()).toBe(1);

      const job = await prisma.verifiJob.findUniqueOrThrow({ where: { id: first.id }, include: { requirements: true } });
      expect(job).toMatchObject({ tenantId: a.id, jobOrderId: jo, installationType: 'REPAIR', status: 'ASSIGNED', createdById: a.ids.leader });
      expect(job.scenarios).toEqual({ privateProperty: false, bracketRefused: false, overSpan: false, stencilUnreadable: false });
      const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'verifi.INVENTORY_JOB_LINKED' } });
      expect(log).toMatchObject({ tenantId: a.id, entity: 'verifi_job', entityId: first.id, createdById: a.ids.leader, data: { jobOrderId: jo } });

      const row = (await list(a.auth.leader).expect(200)).body.rows[0];
      expect(row.verifiJob).toEqual({ id: first.id, status: 'ASSIGNED' });
    });

    it('snapshots repair vs installation steps, with SUPPORTING_DOCS needing no photo until a site condition is ticked', async () => {
      const steps = async (type: 'ACTIVATION' | 'REPAIR') => {
        const { id } = (await open(a.auth.leader, await dispatched(a, { type })).expect(200)).body;
        return prisma.verifiJobRequirement.findMany({ where: { jobId: id } });
      };
      const repair = await steps('REPAIR');
      expect(repair.map((r) => r.code).sort()).toEqual(['POWER_NAP', 'POWER_NIU', 'SIGNED_SAR', 'SPEED_TEST']);
      expect(repair.filter((r) => r.optional).map((r) => r.code)).toEqual(['POWER_NAP']);

      const install = await steps('ACTIVATION');
      expect(install).toHaveLength(14);
      expect(install.filter((r) => r.optional).map((r) => r.code).sort()).toEqual(['SPEED_TEST', 'SUBSCRIBER_SELFIE']);
      expect(install.find((r) => r.code === 'SUPPORTING_DOCS')).toMatchObject({ minPhotos: 0, snapshot: expect.objectContaining({ version: 1 }) });
    });

    it('answers 404 to an admin until a technician has opened the job, then returns it', async () => {
      const jo = await dispatched(a);
      const res = await open(a.auth.admin, jo).expect(404);
      expect(res.body.message).toBe('No technician has opened this job in VeriFi yet, so it has no SAR or photos to show.');
      expect(await prisma.verifiJob.count()).toBe(0);
      const { id } = (await open(a.auth.leader, jo).expect(200)).body;
      expect((await open(a.auth.dispatch, jo).expect(200)).body).toEqual({ id });
      await open(b.auth.admin, jo).expect(404);
    });

    it("refuses a driver alone, another team, another tenant and a type VeriFi doesn't verify", async () => {
      const jo = await dispatched(a);
      for (const auth of [a.auth.driver, a.auth.other, b.auth.leader]) {
        const res = await open(auth, jo).expect(404);
        expect(res.body.message).toBe('Job not found.');
      }
      await open(a.auth.leader, await dispatched(a, { type: 'VISIT' })).expect(404);
      await open(a.auth.leader, crypto.randomUUID()).expect(404);
      expect(await prisma.verifiJob.count()).toBe(0);
    });

    it('returns one job when two opens race', async () => {
      const jo = await dispatched(a);
      const [x, y] = await Promise.all([open(a.auth.leader, jo), open(a.auth.member, jo)]);
      expect([x.status, y.status]).toEqual([200, 200]);
      expect(x.body).toEqual(y.body);
      expect(await prisma.verifiJob.count()).toBe(1);
    });
  });
});
