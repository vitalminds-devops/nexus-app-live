import type { INestApplication } from '@nestjs/common';
import { requirements } from '@nexus/verifi-shared';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createApp, createSuperAdmin, resetDb } from './helpers.js';
import { dispatchedJobOrder, verifiPhoto, verifiTenant, type VerifiTenant } from './verifi-fixtures.js';

describe('VeriFi management: requirements, dashboard, review, reports, overview (M15)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: VerifiTenant;
  let b: VerifiTenant;
  const http = () => request(app.getHttpServer());
  const get = (auth: string, path: string) => http().get(`/verifi${path}`).set('Authorization', auth);

  /** A started job on a repair dispatched to the leader's team. */
  async function startedJob(t: VerifiTenant) {
    const jo = await dispatchedJobOrder(app, prisma, t, { type: 'REPAIR' });
    const { id } = (await http().post(`/verifi/job-orders/${jo.id}/open`).set('Authorization', t.auth.leader).expect(200)).body;
    await http().post(`/verifi/jobs/${id}/start`).set('Authorization', t.auth.leader).expect(200);
    return { id: id as string, tenantId: t.id, jobOrderId: jo.id };
  }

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
    a = await verifiTenant(app, prisma, root.id);
    b = await verifiTenant(app, prisma, root.id);
  });

  it('gives both roles the evidence steps, and admins alone the review, reports and overview', async () => {
    expect((await get(a.auth.leader, '/requirements').expect(200)).body).toHaveLength(requirements.length);
    for (const path of ['/review', '/reports', '/admin/overview']) {
      await get(a.auth.leader, path).expect(403);
      await get(a.auth.dispatch, path).expect(200);
    }
  });

  it('reviews the last 7 days of active photos, newest first, filtered by outcome, within the tenant', async () => {
    const job = await startedJob(a);
    const passed = await verifiPhoto(prisma, job, a.ids.leader, 'POWER_NIU', 'PASSED');
    const retake = await verifiPhoto(prisma, job, a.ids.member, 'SPEED_TEST', 'RETAKE_REQUIRED');
    const old = await verifiPhoto(prisma, job, a.ids.leader, 'MODEM_SERIAL', 'PASSED');
    await prisma.verifiPhoto.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 8 * 24 * 3600_000) } });
    await verifiPhoto(prisma, await startedJob(b), b.ids.leader, 'POWER_NIU', 'PASSED');

    const all = (await get(a.auth.admin, '/review').expect(200)).body;
    expect(all).toMatchObject({ days: 7, page: 1, total: 2 });
    expect(all.rows.map((r: { id: string }) => r.id)).toEqual([retake.id, passed.id]);
    expect(all.rows[0]).toMatchObject({ category: 'SPEED_TEST', status: 'RETAKE_REQUIRED', job: { id: job.id, status: 'IN_PROGRESS' } });
    expect(all.rows[0].technician).toBeTruthy();
    expect((await get(a.auth.admin, '/review?status=RETAKE').expect(200)).body.rows.map((r: { id: string }) => r.id)).toEqual([retake.id]);
    await get(a.auth.admin, '/review?status=OTHER').expect(400);
  });

  it('reports work per technician over 7 or 30 days, and refuses other periods', async () => {
    const job = await startedJob(a);
    const first = await verifiPhoto(prisma, job, a.ids.leader, 'SPEED_TEST', 'RETAKE_REQUIRED');
    const retake = await verifiPhoto(prisma, job, a.ids.leader, 'SPEED_TEST', 'PASSED');
    await prisma.verifiPhoto.update({ where: { id: retake.id }, data: { replacesId: first.id } });
    await verifiPhoto(prisma, job, a.ids.member, 'POWER_NIU', 'PASSED');

    const report = (await get(a.auth.admin, '/reports?days=30').expect(200)).body;
    expect(report.days).toBe(30);
    expect(report.technicians).toHaveLength(2);
    const leader = report.technicians.find((t: { technicianId: string }) => t.technicianId === a.ids.leader);
    expect(leader).toMatchObject({ photos: 2, firstTryPass: 0, retakes: 1, sentBack: 0, jobsSubmitted: 0 });
    expect(report.mostRetaken).toEqual([{ category: 'SPEED_TEST', retakes: 1 }]);
    expect((await get(a.auth.admin, '/reports').expect(200)).body.days).toBe(7);
    await get(a.auth.admin, '/reports?days=14').expect(400);
  });

  it('overview counts job progress, photos and the AI state; the dashboard counts a technician\'s own work', async () => {
    await startedJob(a);
    const withPhotos = await startedJob(a);
    await verifiPhoto(prisma, withPhotos, a.ids.leader, 'POWER_NIU', 'RETAKE_REQUIRED');
    await verifiPhoto(prisma, withPhotos, a.ids.leader, 'SPEED_TEST', 'PENDING');

    const overview = (await get(a.auth.admin, '/admin/overview').expect(200)).body;
    expect(overview.jobProgress).toEqual({ notStarted: 1, takingPhotos: 1, sarSigned: 0, withRetakes: 0, completed: 0 });
    expect(overview.allTime).toEqual({ passed: 0, retake: 1, pending: 1 });
    expect(overview.photosByDay).toHaveLength(1);
    expect(overview.photosByDay[0]).toMatchObject({ passed: 0, retake: 1, pending: 1 });
    expect(overview.ai).toMatchObject({ enabled: false, checksThisMonth: 0, tokensThisMonth: 0 });

    const mine = (await get(a.auth.leader, '/dashboard').expect(200)).body;
    expect(mine).toEqual({ jobsToday: expect.any(Number), sarsToSign: 2, retakes: 1 });
    expect((await get(b.auth.leader, '/dashboard').expect(200)).body).toMatchObject({ sarsToSign: 0, retakes: 0 });
  });

  it('gives the Validation tabs server-side counts that ignore only the status tab', async () => {
    const [first] = [await startedJob(a), await startedJob(a), await startedJob(a)];
    await prisma.verifiJob.update({ where: { id: first.id }, data: { status: 'APPROVED', approvedAt: new Date() } });
    const counts = async (query: string) => (await get(a.auth.admin, `/jobs${query}`).expect(200)).body.counts;
    const expected = { all: 3, inProgress: 2, approved: 1 };
    for (const tab of ['', '?status=IN_PROGRESS', '?status=APPROVED']) expect(await counts(tab)).toEqual(expected);
    // The search and the other filters do narrow them.
    expect(await counts('?q=no-such-customer&status=APPROVED')).toEqual({ all: 0, inProgress: 0, approved: 0 });
    expect(await counts('?serviceType=ACTIVATION')).toEqual({ all: 0, inProgress: 0, approved: 0 });
  });
});
