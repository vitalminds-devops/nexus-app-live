import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createApp, createSuperAdmin, resetDb } from './helpers.js';
import { dispatchedJobOrder, verifiPhoto, verifiTenant, type VerifiTenant } from './verifi-fixtures.js';

const none = { privateProperty: false, bracketRefused: false, overSpan: false, stencilUnreadable: false };
const details = { napCode: 'NAP-CAL-01', portNumber: 4, modemSerial: 'ZTEG1234', bundleBoxSerial: 'BB-9' };

describe('VeriFi jobs API (M5)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: VerifiTenant;
  let b: VerifiTenant;
  const http = () => request(app.getHttpServer());
  const as = (auth: string) => ({
    get: (path: string) => http().get(`/verifi/jobs${path}`).set('Authorization', auth),
    post: (path: string) => http().post(`/verifi/jobs${path}`).set('Authorization', auth),
    put: (path: string, body: object) => http().put(`/verifi/jobs${path}`).set('Authorization', auth).send(body),
  });

  /** Opens a job order of `type` as the leader and returns the VeriFi job, optionally started. */
  async function job(type: 'ACTIVATION' | 'REPAIR', started = true) {
    const jo = await dispatchedJobOrder(app, prisma, a, { type });
    const { id } = (await http().post(`/verifi/job-orders/${jo.id}/open`).set('Authorization', a.auth.leader).expect(200)).body;
    if (started) await as(a.auth.leader).post(`/${id}/start`).expect(200);
    return { id, tenantId: a.id, jobOrderId: jo.id, joNumber: jo.joNumber };
  }
  const revisionOf = async (id: string) => (await prisma.verifiJob.findUniqueOrThrow({ where: { id } })).revision;
  const statusOf = async (photoId: string) => (await prisma.verifiPhoto.findUniqueOrThrow({ where: { id: photoId } })).status;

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

  describe('start and detail', () => {
    it('starts an assigned job once, and only a technician can', async () => {
      const { id } = await job('REPAIR', false);
      await as(a.auth.admin).post(`/${id}/start`).expect(403);
      const started = (await as(a.auth.member).post(`/${id}/start`).expect(200)).body;
      expect(started).toMatchObject({ id, status: 'IN_PROGRESS', revision: 1 });
      expect((await as(a.auth.leader).post(`/${id}/start`).expect(200)).body).toMatchObject({ status: 'IN_PROGRESS', revision: 1 });
      await as(a.auth.other).post(`/${id}/start`).expect(404);
    });

    it('returns the job with the job order fields read from Nexus, its steps and the retake limit', async () => {
      const j = await job('ACTIVATION');
      await prisma.jobOrder.update({ where: { id: j.jobOrderId }, data: { napCode: 'NAP-PLAN', modemSerialNumber: 'OLD', dispatchRemarks: 'Gate code 12' } });
      const body = (await as(a.auth.admin).get(`/${j.id}`).expect(200).expect('Cache-Control', 'private, no-store')).body;
      expect(body).toMatchObject({
        id: j.id,
        status: 'IN_PROGRESS',
        installationType: 'ACTIVATION',
        retakeLimit: 3,
        photos: [],
        decisions: [],
        jobOrder: { joNumber: j.joNumber, type: 'ACTIVATION', customerName: 'Fe Field', napCode: 'NAP-PLAN', modemSerial: 'OLD', remarks: 'Gate code 12', leader: 'Test User', members: ['Test User'] },
        sar: { state: 'MISSING', id: null, number: null, links: { form: `/job-orders/${j.jobOrderId}/sar`, pdf: null } },
      });
      expect(body.requirements).toHaveLength(14);
      await as(a.auth.other).get(`/${j.id}`).expect(404);
      await as(b.auth.admin).get(`/${j.id}`).expect(404);
    });
  });

  describe('site conditions', () => {
    it('refuses changes before the job is started and on a stale revision', async () => {
      const notStarted = await job('ACTIVATION', false);
      const res = await as(a.auth.leader).put(`/${notStarted.id}/scenarios`, { revision: 0, scenarios: none }).expect(409);
      expect(res.body.message).toBe('Start the job before changing it.');
      const j = await job('ACTIVATION');
      const stale = await as(a.auth.leader).put(`/${j.id}/scenarios`, { revision: 0, scenarios: none }).expect(409);
      expect(stale.body.message).toBe('Job changed. Reload and retry.');
      await as(a.auth.leader).put(`/${j.id}/scenarios`, { revision: 1, scenarios: { overSpan: 'yes' } }).expect(400);
      await as(a.auth.admin).put(`/${j.id}/scenarios`, { revision: 1, scenarios: none }).expect(403);
    });

    it('lets one of two edits on the same revision win; the other gets 409', async () => {
      const j = await job('ACTIVATION');
      const [x, y] = await Promise.all([
        as(a.auth.leader).put(`/${j.id}/scenarios`, { revision: 1, scenarios: { ...none, overSpan: true } }),
        as(a.auth.member).put(`/${j.id}/scenarios`, { revision: 1, scenarios: { ...none, privateProperty: true } }),
      ]);
      expect([x.status, y.status].sort()).toEqual([200, 409]);
      expect(await revisionOf(j.id)).toBe(2);
    });

    it('requires a supporting document only while a condition is ticked, and drops its photos when none is', async () => {
      const j = await job('ACTIVATION');
      const docs = async () => (await prisma.verifiJobRequirement.findUniqueOrThrow({ where: { jobId_code: { jobId: j.id, code: 'SUPPORTING_DOCS' } } })).minPhotos;
      const ticked = (await as(a.auth.leader).put(`/${j.id}/scenarios`, { revision: 1, scenarios: { ...none, bracketRefused: true } }).expect(200)).body;
      expect(ticked).toMatchObject({ revision: 2, scenarios: { ...none, bracketRefused: true } });
      expect(await docs()).toBe(1);
      const photo = await verifiPhoto(prisma, j, a.ids.leader, 'SUPPORTING_DOCS');
      await as(a.auth.leader).put(`/${j.id}/scenarios`, { revision: 2, scenarios: none }).expect(200);
      expect(await docs()).toBe(0);
      expect((await prisma.verifiPhoto.findUniqueOrThrow({ where: { id: photo.id } })).active).toBe(false);

      const log = await prisma.auditLog.findMany({ where: { action: 'verifi.JOB_SCENARIOS_UPDATED', entityId: j.id }, orderBy: { createdAt: 'asc' } });
      expect(log.map((l) => l.data)).toEqual([
        { before: none, after: { ...none, bracketRefused: true } },
        { before: { ...none, bracketRefused: true }, after: none },
      ]);
    });

    it('sets the NAP stencil photos back to PENDING when "stencil unreadable" changes, except one an admin sent back', async () => {
      const j = await job('ACTIVATION');
      const stencil = await verifiPhoto(prisma, j, a.ids.leader, 'NAP_STENCIL');
      const sentBack = await verifiPhoto(prisma, j, a.ids.leader, 'NAP_STENCIL', 'RETAKE_REQUIRED');
      await prisma.verifiReviewDecision.create({ data: { tenantId: a.id, jobId: j.id, photoId: sentBack.id, decision: 'RETAKE_REQUIRED', reason: 'Blurred', createdById: a.ids.admin } });
      const modem = await verifiPhoto(prisma, j, a.ids.leader, 'MODEM_SERIAL');

      await as(a.auth.leader).put(`/${j.id}/scenarios`, { revision: 1, scenarios: { ...none, overSpan: true } }).expect(200);
      expect(await statusOf(stencil.id)).toBe('PASSED');
      await as(a.auth.leader).put(`/${j.id}/scenarios`, { revision: 2, scenarios: { ...none, overSpan: true, stencilUnreadable: true } }).expect(200);
      expect([await statusOf(stencil.id), await statusOf(sentBack.id), await statusOf(modem.id)]).toEqual(['PENDING', 'RETAKE_REQUIRED', 'PASSED']);
    });
  });

  describe('installation details', () => {
    it('saves Activation details without a NAP lookup (napPortId optional) and shows them over the job order values', async () => {
      const j = await job('ACTIVATION');
      const saved = (await as(a.auth.leader).put(`/${j.id}/activation`, { revision: 1, activation: details }).expect(200)).body;
      expect(saved).toMatchObject({ revision: 2, activation: details, jobOrder: { napCode: 'NAP-CAL-01', portNumber: 4, modemSerial: 'ZTEG1234', bundleBoxSerial: 'BB-9' } });
      const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'verifi.JOB_ACTIVATION_SAVED' } });
      expect(log.data).toEqual({ before: null, after: details });
      // Draft values only: the job order itself is unchanged until FOC Installed (M8).
      expect(await prisma.jobOrder.findUniqueOrThrow({ where: { id: j.jobOrderId } })).toMatchObject({ actualNapCode: null, modemSerialNumber: null });
    });

    it('validates only the schema, with the old messages', async () => {
      const j = await job('ACTIVATION');
      const res = await as(a.auth.leader).put(`/${j.id}/activation`, { revision: 1, activation: { ...details, napCode: ' ', modemSerial: '' } }).expect(400);
      expect(JSON.stringify(res.body)).toContain('Enter the NAP code.');
      expect(JSON.stringify(res.body)).toContain('Enter the modem serial.');
      await as(a.auth.leader).put(`/${j.id}/activation`, { revision: 1, activation: { ...details, portNumber: 0 } }).expect(400);
      expect(await revisionOf(j.id)).toBe(1);
    });

    it('refuses a repair, a job not started and a stale revision', async () => {
      const repair = await job('REPAIR');
      const res = await as(a.auth.leader).put(`/${repair.id}/activation`, { revision: 1, activation: details }).expect(400);
      expect(res.body.message).toBe('Only Activation job orders have installation details.');
      const notStarted = await job('ACTIVATION', false);
      await as(a.auth.leader).put(`/${notStarted.id}/activation`, { revision: 0, activation: details }).expect(409);
      const j = await job('ACTIVATION');
      await as(a.auth.leader).put(`/${j.id}/activation`, { revision: 7, activation: details }).expect(409);
    });

    it('sets the modem serial and NAP stencil photos back to PENDING only when the details change', async () => {
      const j = await job('ACTIVATION');
      await as(a.auth.leader).put(`/${j.id}/activation`, { revision: 1, activation: details }).expect(200);
      const modem = await verifiPhoto(prisma, j, a.ids.leader, 'MODEM_SERIAL');
      const stencil = await verifiPhoto(prisma, j, a.ids.leader, 'NAP_STENCIL', 'FAILED');
      const niu = await verifiPhoto(prisma, j, a.ids.leader, 'POWER_NIU');

      await as(a.auth.leader).put(`/${j.id}/activation`, { revision: 2, activation: details }).expect(200);
      expect([await statusOf(modem.id), await statusOf(stencil.id)]).toEqual(['PASSED', 'FAILED']);

      await as(a.auth.leader).put(`/${j.id}/activation`, { revision: 3, activation: { ...details, modemSerial: 'ZTEG9999', napPortId: 12 } }).expect(200);
      expect([await statusOf(modem.id), await statusOf(stencil.id), await statusOf(niu.id)]).toEqual(['PENDING', 'PENDING', 'PASSED']);
    });
  });

  describe('Validation list', () => {
    it("lists started jobs of the caller's teams, filtered by status, service type and search", async () => {
      const assigned = await job('ACTIVATION', false);
      const install = await job('ACTIVATION');
      const repair = await job('REPAIR');
      await prisma.verifiJob.update({ where: { id: repair.id }, data: { status: 'APPROVED', approvedAt: new Date() } });
      const theirs = await dispatchedJobOrder(app, prisma, a, { leader: a.ids.other });
      const { id: theirJob } = (await http().post(`/verifi/job-orders/${theirs.id}/open`).set('Authorization', a.auth.other).expect(200)).body;
      await as(a.auth.other).post(`/${theirJob}/start`).expect(200);

      const ids = async (auth: string, query = '') => (await as(auth).get(`?${query}`).expect(200)).body.rows.map((r: { id: string }) => r.id).sort();
      expect(await ids(a.auth.leader)).toEqual([install.id, repair.id].sort());
      expect(await ids(a.auth.leader)).not.toContain(assigned.id);
      expect(await ids(a.auth.admin)).toEqual([install.id, repair.id, theirJob].sort());
      expect(await ids(b.auth.admin)).toEqual([]);
      expect(await ids(a.auth.leader, 'status=APPROVED')).toEqual([repair.id]);
      expect(await ids(a.auth.leader, 'status=IN_PROGRESS')).toEqual([install.id]);
      expect(await ids(a.auth.leader, 'serviceType=REPAIR')).toEqual([repair.id]);
      expect(await ids(a.auth.leader, `q=${install.joNumber}`)).toEqual([install.id]);
      expect(await ids(a.auth.leader, 'q=fe%20')).toEqual([install.id, repair.id].sort());

      const page = (await as(a.auth.admin).get('?page=1').expect(200)).body;
      expect(page).toMatchObject({ page: 1, pageSize: 15, total: 3 });
      expect(page.rows[0]).toMatchObject({ jobOrder: { customerName: 'Fe Field', joNumber: expect.any(String) } });
      await as(a.auth.admin).get('?status=ASSIGNED').expect(400);
      await as(a.auth.admin).get('?serviceType=VISIT').expect(400);
    });
  });
});
