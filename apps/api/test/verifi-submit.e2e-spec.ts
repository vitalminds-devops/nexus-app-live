import type { INestApplication } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { vi } from 'vitest';
import { businessDay } from '../src/job-orders/numbers.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SAR_RECORDS_PORT, type SarRecordsPort } from '../src/verifi/ports/sar-records.port.js';
import { createApp, createSuperAdmin, deferred, resetDb } from './helpers.js';
import { dispatchedJobOrder, sarBody, verifiPhoto, verifiTenant, type VerifiTenant } from './verifi-fixtures.js';

describe('VeriFi submit and admin retake request (M10)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: VerifiTenant;
  let b: VerifiTenant;
  const http = () => request(app.getHttpServer());
  const submit = (auth: string, jobId: string) => http().post(`/verifi/jobs/${jobId}/submit`).set('Authorization', auth);
  const sendBack = (auth: string, photoId: string, reason = 'The meter reading is cut off.') =>
    http().post(`/verifi/photos/${photoId}/request-retake`).set('Authorization', auth).send({ reason });

  /** A started repair job dispatched today (Nexus's SAR is same-day), optionally with its Nexus SAR and a checked NIU photo. */
  async function repair(opts: { sar?: boolean; photo?: 'PASSED' | 'PENDING' | 'RETAKE_REQUIRED' | null } = {}) {
    const { timezone } = await prisma.tenant.findUniqueOrThrow({ where: { id: a.id } });
    const jo = await dispatchedJobOrder(app, prisma, a, { type: 'REPAIR', day: businessDay(new Date(), timezone) });
    const { id } = (await http().post(`/verifi/job-orders/${jo.id}/open`).set('Authorization', a.auth.leader).expect(200)).body;
    await http().post(`/verifi/jobs/${id}/start`).set('Authorization', a.auth.leader).expect(200);
    if (opts.sar ?? true) await http().put(`/job-orders/${jo.id}/sar`).set('Authorization', a.auth.leader).send(sarBody()).expect(200);
    const owner = { id, tenantId: a.id, jobOrderId: jo.id };
    // A repair needs the speed test and the NIU reading; the NAP reading is optional (Appendix A7).
    await verifiPhoto(prisma, owner, a.ids.leader, 'SPEED_TEST', 'PASSED');
    const photo = opts.photo === null ? null : await verifiPhoto(prisma, owner, a.ids.leader, 'POWER_NIU', opts.photo ?? 'PASSED');
    return { id: id as string, jobOrderId: jo.id, photoId: photo?.id };
  }
  const job = (id: string) => prisma.verifiJob.findUniqueOrThrow({ where: { id } });
  const message = async (res: request.Test) => (await res.expect(400)).body.message;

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

  describe('submit', () => {
    it('approves a job with every required photo checked and a completed, signed Nexus SAR, and audits it', async () => {
      const r = await repair();
      const before = await job(r.id);
      const res = (await submit(a.auth.member, r.id).expect(200)).body;
      expect(res).toMatchObject({ id: r.id, status: 'APPROVED', revision: before.revision + 1, sar: { state: 'COMPLETED' } });
      expect((await job(r.id)).approvedAt).not.toBeNull();
      const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'verifi.JOB_SUBMITTED', entityId: r.id } });
      expect(log).toMatchObject({ tenantId: a.id, entity: 'verifi_job', createdById: a.ids.member, data: { jobOrderId: r.jobOrderId, sarRevision: 1 } });
    });

    it('refuses with its own message when the Nexus SAR is missing, and when it lost a signature', async () => {
      const noSar = await repair({ sar: false });
      expect(await message(submit(a.auth.leader, noSar.id))).toBe('Complete and sign the digital SAR before submission.');

      const r = await repair();
      const revision = await prisma.serviceAcceptanceReportRevision.findFirstOrThrow({ where: { report: { jobOrderId: r.jobOrderId } } });
      await prisma.file.update({ where: { id: revision.engineerSignatureFileId }, data: { deletedAt: new Date() } });
      expect(await message(submit(a.auth.leader, r.id))).toBe('The SAR is missing a signature. Correct the SAR and have both parties sign it again before submission.');
      expect((await job(r.id)).status).toBe('IN_PROGRESS');
    });

    it('never approves on a SAR whose signature was removed while submit was running', async () => {
      const r = await repair();
      const revision = await prisma.serviceAcceptanceReportRevision.findFirstOrThrow({ where: { report: { jobOrderId: r.jobOrderId } } });
      // Submit is paused where it reads the SAR; a signature is removed meanwhile (an admin deleting the file).
      const records = app.get<SarRecordsPort>(SAR_RECORDS_PORT, { strict: false });
      const reading = deferred<void>();
      const resume = deferred<void>();
      const pause = (method: 'find' | 'findLocked', after: boolean) => {
        if (!(method in records)) return null;
        const original = (records[method] as (...args: unknown[]) => Promise<unknown>).bind(records);
        return vi.spyOn(records, method as 'find').mockImplementation((async (...args: unknown[]) => {
          if (after) {
            const result = await original(...args);
            reading.resolve();
            await resume.promise;
            return result;
          }
          reading.resolve();
          await resume.promise;
          return original(...args);
        }) as SarRecordsPort['find']);
      };
      const spies = [pause('find', true), pause('findLocked', false)];
      try {
        const submitting = submit(a.auth.leader, r.id).then((res) => res.status);
        await reading.promise;
        await prisma.file.update({ where: { id: revision.engineerSignatureFileId }, data: { deletedAt: new Date() } });
        resume.resolve();
        expect(await submitting).toBe(409);
        expect((await job(r.id)).status).toBe('IN_PROGRESS');
      } finally {
        for (const spy of spies) spy?.mockRestore();
      }
    });

    it('requires retry when a new SAR revision commits after submit starts', async () => {
      const r = await repair();
      const records = app.get<SarRecordsPort>(SAR_RECORDS_PORT, { strict: false });
      const findLocked = records.findLocked.bind(records);
      const reading = deferred<void>();
      const resume = deferred<void>();
      const paused = vi.spyOn(records, 'findLocked').mockImplementationOnce(async (...args) => {
        reading.resolve();
        await resume.promise;
        return findLocked(...args);
      });
      const submitting = submit(a.auth.leader, r.id).then((res) => res.status);
      try {
        await reading.promise;
        await http().put(`/job-orders/${r.jobOrderId}/sar`).set('Authorization', a.auth.leader).send(sarBody(1)).expect(200);
      } finally {
        resume.resolve();
        paused.mockRestore();
      }
      expect(await submitting).toBe(409);
      expect((await job(r.id)).status).toBe('IN_PROGRESS');
      await submit(a.auth.leader, r.id).expect(200);
      const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'verifi.JOB_SUBMITTED', entityId: r.id } });
      expect(log.data).toMatchObject({ sarRevision: 2 });
    });

    it('refuses a missing photo and a photo still being checked, but not one that failed its AI check', async () => {
      expect(await message(submit(a.auth.leader, (await repair({ photo: null })).id))).toBe('Missing evidence: Power meter at NIU.');
      expect(await message(submit(a.auth.leader, (await repair({ photo: 'PENDING' })).id))).toBe('Wait for photo checks to finish before submission.');
      await submit(a.auth.leader, (await repair({ photo: 'RETAKE_REQUIRED' })).id).expect(200);
    });

    it('refuses a job not started or already approved, an admin, another team and another tenant', async () => {
      const { timezone } = await prisma.tenant.findUniqueOrThrow({ where: { id: a.id } });
      const jo = await dispatchedJobOrder(app, prisma, a, { type: 'REPAIR', day: businessDay(new Date(), timezone) });
      const { id: assigned } = (await http().post(`/verifi/job-orders/${jo.id}/open`).set('Authorization', a.auth.leader).expect(200)).body;
      expect(await message(submit(a.auth.leader, assigned))).toBe('Start the job before submitting evidence.');

      const r = await repair();
      await submit(a.auth.leader, r.id).expect(200);
      expect(await message(submit(a.auth.leader, r.id))).toBe('Start the job before submitting evidence.');
      await submit(a.auth.admin, r.id).expect(403);
      await submit(a.auth.other, r.id).expect(404);
      await submit(b.auth.leader, r.id).expect(404);
      expect(await prisma.auditLog.count({ where: { action: 'verifi.JOB_SUBMITTED' } })).toBe(1);
    });
  });

  describe('admin retake request', () => {
    it('sends a photo back with a reason, reopens an approved job, blocks submit until it is retaken, and audits it', async () => {
      const r = await repair();
      await submit(a.auth.leader, r.id).expect(200);

      const sent = (await sendBack(a.auth.dispatch, r.photoId!).expect(200)).body;
      expect(sent).toMatchObject({ photoId: r.photoId, status: 'RETAKE_REQUIRED', decision: { reason: 'The meter reading is cut off.' } });
      expect(await job(r.id)).toMatchObject({ status: 'RETAKE_REQUIRED', approvedAt: null });
      const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'verifi.PHOTO_RETAKE_REQUESTED', entityId: r.photoId } });
      expect(log).toMatchObject({ tenantId: a.id, createdById: a.ids.dispatch, data: { jobId: r.id, category: 'POWER_NIU', previousStatus: 'PASSED', reason: 'The meter reading is cut off.' } });

      // The technician sees the reason on the job page (no notifications: decision 0013 § 6).
      const page = (await http().get(`/verifi/jobs/${r.id}`).set('Authorization', a.auth.leader).expect(200)).body;
      expect(page.photos.find((p: { id: string }) => p.id === r.photoId)).toMatchObject({ status: 'RETAKE_REQUIRED', decisions: [{ reason: 'The meter reading is cut off.' }] });
      expect(page.decisions[0]).toMatchObject({ photoId: r.photoId, reason: 'The meter reading is cut off.' });
      expect(await message(submit(a.auth.leader, r.id))).toBe('Retake the photo an administrator sent back: Power meter at NIU.');

      // The retake replaces it (not counted against the retake limit), and once checked the job can be submitted again.
      const bytes = await sharp(randomBytes(800 * 600 * 3), { raw: { width: 800, height: 600, channels: 3 } }).jpeg().toBuffer();
      const replacement = (await http().post(`/verifi/jobs/${r.id}/photos`).set('Authorization', a.auth.leader)
        .field('category', 'POWER_NIU').field('clientId', crypto.randomUUID()).field('capturedAt', new Date().toISOString())
        .field('sha256', createHash('sha256').update(bytes).digest('hex')).field('replacesId', r.photoId!)
        .attach('photo', bytes, { filename: 'p.jpg', contentType: 'image/jpeg' }).expect(201)).body;
      await prisma.verifiPhoto.update({ where: { id: replacement.id }, data: { status: 'PASSED' } });
      await submit(a.auth.leader, r.id).expect(200);
    });

    it('is for VeriFi admins only, with a reason, on an active photo not already sent back, in their own tenant', async () => {
      const r = await repair();
      await sendBack(a.auth.leader, r.photoId!).expect(403);
      await sendBack(a.auth.admin, r.photoId!, 'blur').expect(400);
      await sendBack(b.auth.admin, r.photoId!).expect(404);
      await sendBack(a.auth.admin, r.photoId!).expect(200);
      expect((await sendBack(a.auth.dispatch, r.photoId!).expect(409)).body.message).toBe('This photo was already sent back.');

      const other = await repair();
      await prisma.verifiPhoto.update({ where: { id: other.photoId! }, data: { active: false } });
      expect((await sendBack(a.auth.admin, other.photoId!).expect(409)).body.message).toBe('This photo was replaced by a newer one.');
      expect(await prisma.verifiReviewDecision.count()).toBe(1);
    });
  });
});
