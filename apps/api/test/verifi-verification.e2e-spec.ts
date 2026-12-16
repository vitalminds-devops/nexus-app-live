import type { INestApplication } from '@nestjs/common';
import type { VisionResult } from '@nexus/verifi-shared';
import { createHash, randomBytes } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { VISION_PORT, type VisionPort, type VisionUsage } from '../src/verifi/ports/vision.port.js';
import { CONCURRENCY, VerificationProcessor } from '../src/verifi/verification/verification.processor.js';
import { VerificationService } from '../src/verifi/verification/verification.service.js';
import { createApp, createSuperAdmin, deferred, resetDb } from './helpers.js';
import { dispatchedJobOrder, verifiTenant, type VerifiTenant } from './verifi-fixtures.js';

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
/** A sharp, bright, unique photo: random noise passes the blur and darkness checks and never repeats. */
const noisePhoto = () => sharp(randomBytes(800 * 600 * 3), { raw: { width: 800, height: 600, channels: 3 } }).jpeg({ quality: 85 }).toBuffer();
const extracted: VisionResult['extracted'] = { napCode: null, portNumber: null, serialNumber: null, downloadMbps: null, wavelength: null, powerDbm: null, connectionMethod: 'UNKNOWN' };

/** The vision port with answers chosen per test; never calls Claude. */
class FakeVision implements VisionPort {
  on = true;
  calls: { category: string; context: Record<string, unknown> }[] = [];
  answer: (code: string) => Promise<VisionResult> = async (code) => ({
    findings: (code === 'POWER_NIU' ? ['meterReadable'] : ['modemBackVisible', 'serialReadable']).map((key) => ({ key, result: 'PASS', explanation: 'ok' })),
    extracted: { ...extracted, serialNumber: 'ZTEG1234', wavelength: 1490, powerDbm: -20 },
    summary: 'Looks right.',
    suggestion: '',
  });
  enabled() {
    return this.on;
  }
  async analyze(_image: Buffer, requirement: { code: string }, context: Record<string, unknown>, recordUsage: (u: VisionUsage) => Promise<void>) {
    this.calls.push({ category: requirement.code, context });
    const result = await this.answer(requirement.code);
    await recordUsage({ purpose: 'verification', model: 'fake-model', inputTokens: 100, outputTokens: 20 });
    return { result, provider: 'claude', model: 'fake-model', promptVersion: 'evidence-v35' };
  }
}

describe('VeriFi verification (M7)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let service: VerificationService;
  let processor: VerificationProcessor;
  const fake = new FakeVision();
  let a: VerifiTenant;
  const http = () => request(app.getHttpServer());

  async function startedJob(opts: { serial?: string; planMbps?: number } = {}) {
    const jo = await dispatchedJobOrder(app, prisma, a, { type: 'ACTIVATION' });
    const plan = opts.planMbps === undefined ? undefined : await prisma.plan.create({ data: { tenantId: a.id, family: 'Fiber', name: `Plan ${crypto.randomUUID()}`, downloadMbps: opts.planMbps || null, createdById: a.ids.admin, updatedById: a.ids.admin } });
    await prisma.jobOrder.update({ where: { id: jo.id }, data: { modemSerialNumber: opts.serial ?? 'ZTEG-1234', planId: plan?.id } });
    const { id } = (await http().post(`/verifi/job-orders/${jo.id}/open`).set('Authorization', a.auth.leader).expect(200)).body;
    await http().post(`/verifi/jobs/${id}/start`).set('Authorization', a.auth.leader).expect(200);
    return { id: id as string, jobOrderId: jo.id };
  }

  async function upload(jobId: string, category = 'MODEM_SERIAL', fields: Record<string, string> = { latitude: '13.41', longitude: '121.18', locationAccuracy: '8' }) {
    const bytes = await noisePhoto();
    let req = http().post(`/verifi/jobs/${jobId}/photos`).set('Authorization', a.auth.leader)
      .field('category', category).field('clientId', crypto.randomUUID()).field('capturedAt', new Date().toISOString()).field('sha256', sha(bytes));
    for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
    return (await req.attach('photo', bytes, { filename: 'p.jpg', contentType: 'image/jpeg' }).expect(201)).body.id as string;
  }
  const photo = (id: string) => prisma.verifiPhoto.findUniqueOrThrow({ where: { id }, include: { verifications: true } });

  beforeAll(async () => {
    app = await createApp([], {}, [], [{ provide: VISION_PORT, useValue: fake }]);
    prisma = app.get(PrismaService);
    service = app.get(VerificationService);
    processor = app.get(VerificationProcessor);
    // The test drives the worker by hand.
    processor.onModuleDestroy();
  });
  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await resetDb(prisma);
    fake.on = true;
    fake.calls = [];
    fake.answer = new FakeVision().answer;
    a = await verifiTenant(app, prisma, (await createSuperAdmin(prisma)).id);
  });

  it('passes a photo only when every check passes, and keeps the run with what it was checked against', async () => {
    const job = await startedJob({ planMbps: 200 });
    const id = await upload(job.id);
    expect(await service.verify(id)).toBe(true);
    const p = await photo(id);
    expect(p.status).toBe('PASSED');
    expect(p.verifications).toHaveLength(1);
    expect(p.verifications[0]).toMatchObject({
      provider: 'claude',
      model: 'fake-model',
      promptVersion: 'evidence-v35',
      ruleVersion: 1,
      status: 'PASSED',
      expected: { napCode: '', portNumber: '', modemSerial: 'ZTEG-1234', planMbps: 200 },
    });
    // The expected serial and plan speed never reach the model.
    expect(fake.calls[0].context).toEqual({ napCode: '', portNumber: '', scenarios: expect.any(Object) });
    expect(await prisma.verifiAiUsage.findMany({ select: { tenantId: true, inputTokens: true, outputTokens: true } })).toEqual([{ tenantId: a.id, inputTokens: 100, outputTokens: 20 }]);
  });

  it('checks against the saved installation details over the job order, read at verification time', async () => {
    const job = await startedJob({ serial: 'OLD-SERIAL' });
    const id = await upload(job.id);
    await prisma.jobOrder.update({ where: { id: job.jobOrderId }, data: { modemSerialNumber: 'ZTEG1234' } });
    await service.verify(id);
    expect((await photo(id)).status).toBe('PASSED');

    const revision = (await prisma.verifiJob.findUniqueOrThrow({ where: { id: job.id } })).revision;
    await http().put(`/verifi/jobs/${job.id}/activation`).set('Authorization', a.auth.leader)
      .send({ revision, activation: { napCode: 'NAP-9', portNumber: 3, modemSerial: 'OTHER99', bundleBoxSerial: 'BB' } }).expect(200);
    expect((await photo(id)).status).toBe('PENDING');
    await service.verify(id);
    const p = await photo(id);
    expect(p.status).toBe('RETAKE_REQUIRED');
    expect(p.verifications.at(-1)!.expected).toMatchObject({ napCode: 'NAP-9', portNumber: '3', modemSerial: 'OTHER99' });
  });

  it('needs a retake when a quick check fires, even if the AI passes', async () => {
    const job = await startedJob();
    const noGps = await upload(job.id, 'MODEM_SERIAL', {});
    await service.verify(noGps);
    const p = await photo(noGps);
    expect(p.status).toBe('RETAKE_REQUIRED');
    expect(p.verifications[0].findings).toEqual(expect.arrayContaining([expect.objectContaining({ key: 'captureLocation', result: 'UNCERTAIN' })]));
  });

  it('leaves the photo PENDING with no verdict when AI is off or the provider fails', async () => {
    const job = await startedJob();
    const id = await upload(job.id);
    fake.on = false;
    await expect(service.verify(id)).rejects.toThrow('Claude AI is disabled or missing its API key; photo left pending.');
    fake.on = true;
    fake.answer = async () => {
      throw new Error('overloaded');
    };
    await expect(service.verify(id)).rejects.toThrow('overloaded');
    await processor.tick();
    await processor.drain();
    const p = await photo(id);
    expect([p.status, p.verifications.length]).toEqual(['PENDING', 0]);
  });

  it('discards a result when the photo was replaced or sent back while it was being checked', async () => {
    const job = await startedJob();
    for (const change of ['replaced', 'sent back'] as const) {
      const id = await upload(job.id);
      const gate = deferred<void>();
      const answer = fake.answer;
      fake.answer = async (code) => {
        await gate.promise;
        return answer(code);
      };
      const running = service.verify(id);
      await vi.waitFor(() => expect(fake.calls.length).toBeGreaterThan(0));
      if (change === 'replaced') await upload(job.id, 'MODEM_SERIAL', { replacesId: id, latitude: '13.41', longitude: '121.18' });
      else await prisma.verifiReviewDecision.create({ data: { tenantId: a.id, jobId: job.id, photoId: id, decision: 'RETAKE_REQUIRED', reason: 'Blurred', createdById: a.ids.admin } });
      gate.resolve();
      expect(await running).toBe(false);
      expect((await photo(id)).verifications).toHaveLength(0);
      fake.answer = answer;
      fake.calls = [];
    }
  });

  it('discards a result when the installation details changed while it was being checked, and checks the photo again', async () => {
    const job = await startedJob({ serial: 'ZTEG1234' });
    const id = await upload(job.id);
    const gate = deferred<void>();
    const answer = fake.answer;
    fake.answer = async (code) => {
      await gate.promise;
      return answer(code);
    };
    const running = service.verify(id);
    await vi.waitFor(() => expect(fake.calls.length).toBeGreaterThan(0));
    // Mid-check, the technician corrects the modem serial: the check started against the old one.
    const { revision } = await prisma.verifiJob.findUniqueOrThrow({ where: { id: job.id } });
    await http().put(`/verifi/jobs/${job.id}/activation`).set('Authorization', a.auth.leader)
      .send({ revision, activation: { napCode: 'NAP-9', portNumber: 3, modemSerial: 'OTHER99', bundleBoxSerial: 'BB' } }).expect(200);
    gate.resolve();
    expect(await running).toBe(false);
    // No stale verdict: still pending for a check against the new serial, with no run shown on the job page.
    expect(await photo(id)).toMatchObject({ status: 'PENDING', verifications: [] });
    fake.answer = answer;
  });

  it('checks at most three photos at once, and picks up every PENDING photo (so a restart recovers by itself)', async () => {
    const job = await startedJob();
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push(await upload(job.id));
    ids.push(await upload(job.id, 'POWER_NIU'), await upload(job.id, 'POWER_NIU'));
    const gate = deferred<void>();
    const answer = fake.answer;
    fake.answer = async (code) => {
      await gate.promise;
      return answer(code);
    };
    await processor.tick();
    await vi.waitFor(() => expect(fake.calls).toHaveLength(CONCURRENCY));
    await processor.tick();
    expect(fake.calls).toHaveLength(CONCURRENCY);
    gate.resolve();
    await processor.drain();
    await processor.tick();
    await processor.drain();
    expect(fake.calls).toHaveLength(5);
    for (const id of ids) expect((await photo(id)).status).not.toBe('PENDING');
  });

  it('claims each photo for one instance only, holds it for the lease, and takes back one a dead instance held', async () => {
    const job = await startedJob();
    for (let i = 0; i < 3; i++) await upload(job.id);
    for (let i = 0; i < 2; i++) await upload(job.id, 'POWER_NIU');
    // Two instances claiming at the same moment never get the same photo.
    const [first, second] = await Promise.all([service.claim(3), service.claim(3)]);
    const ids = [...first, ...second].map((c) => c.id);
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(5);
    expect(await service.claim(3)).toEqual([]);
    // The instance holding one of them stopped: once its lease ends, the photo is claimed again.
    await prisma.verifiPhoto.update({ where: { id: ids[0] }, data: { nextCheckAt: new Date(Date.now() - 1000) } });
    expect((await service.claim(3)).map((c) => c.id)).toEqual([ids[0]]);
  });

  it('records a failed check and waits longer before each retry', async () => {
    const job = await startedJob();
    const id = await upload(job.id);
    fake.answer = async () => {
      throw new Error('overloaded');
    };
    const before = Date.now();
    await processor.tick();
    await processor.drain();
    const p = await prisma.verifiPhoto.findUniqueOrThrow({ where: { id } });
    expect([p.status, p.checkAttempts]).toEqual(['PENDING', 1]);
    expect(p.nextCheckAt!.getTime() - before).toBeGreaterThanOrEqual(29_000);
    await processor.tick();
    await processor.drain();
    expect(fake.calls).toHaveLength(1);
  });

  describe('job orders changed after a check (Q0013-5)', () => {
    async function checkedJob(category: 'MODEM_SERIAL' | 'NAP_STENCIL') {
      const job = await startedJob({ serial: 'ZTEG1234' });
      await prisma.jobOrder.update({ where: { id: job.jobOrderId }, data: { napCode: 'NAP-01', napPortNumber: 4 } });
      const id = await upload(job.id, category);
      await service.verify(id);
      expect((await photo(id)).status).not.toBe('PENDING');
      return { ...job, photoId: id };
    }

    it('re-checks a modem serial photo when the job order serial changes, and leaves it when nothing changed', async () => {
      const job = await checkedJob('MODEM_SERIAL');
      expect(await service.recheckChangedJobOrders()).toBe(0);
      await prisma.jobOrder.update({ where: { id: job.jobOrderId }, data: { napCode: 'NAP-99' } });
      expect(await service.recheckChangedJobOrders()).toBe(0);
      await prisma.jobOrder.update({ where: { id: job.jobOrderId }, data: { modemSerialNumber: 'ZTEG9999' } });
      await processor.tick();
      await processor.drain();
      // Reset, then checked again against the new serial by the same cycle's worker.
      const p = await photo(job.photoId);
      expect(p.verifications).toHaveLength(2);
      expect(p.verifications.at(-1)!.expected).toMatchObject({ modemSerial: 'ZTEG9999' });
    });

    it('re-checks a NAP stencil photo when the NAP code or the port changes', async () => {
      const job = await checkedJob('NAP_STENCIL');
      await prisma.jobOrder.update({ where: { id: job.jobOrderId }, data: { napPortNumber: 5 } });
      expect(await service.recheckChangedJobOrders()).toBe(1);
      expect((await photo(job.photoId)).status).toBe('PENDING');
    });

    it('skips a photo an administrator sent back, a job with saved installation details and a job not in progress', async () => {
      const sentBack = await checkedJob('MODEM_SERIAL');
      await prisma.verifiReviewDecision.create({ data: { tenantId: a.id, jobId: sentBack.id, photoId: sentBack.photoId, decision: 'RETAKE_REQUIRED', reason: 'Blurred', createdById: a.ids.admin } });
      const withDetails = await checkedJob('MODEM_SERIAL');
      await prisma.verifiJob.update({ where: { id: withDetails.id }, data: { activation: { napCode: 'NAP-01', portNumber: 4, modemSerial: 'ZTEG1234', bundleBoxSerial: 'BB' } } });
      const approved = await checkedJob('MODEM_SERIAL');
      await prisma.verifiJob.update({ where: { id: approved.id }, data: { status: 'APPROVED' } });
      for (const job of [sentBack, withDetails, approved]) await prisma.jobOrder.update({ where: { id: job.jobOrderId }, data: { modemSerialNumber: 'CHANGED' } });
      expect(await service.recheckChangedJobOrders()).toBe(0);
    });
  });

  it('gives polling clients what they need to see a change: revision and updatedAt on the job, its photos and both lists', async () => {
    const job = await startedJob();
    const id = await upload(job.id);
    const page = async () => (await http().get(`/verifi/jobs/${job.id}`).set('Authorization', a.auth.leader).expect(200)).body;
    const before = await page();
    expect(before).toMatchObject({ revision: expect.any(Number), updatedAt: expect.any(String) });
    const photoBefore = before.photos.find((p: { id: string }) => p.id === id);
    expect(photoBefore).toMatchObject({ status: 'PENDING', updatedAt: expect.any(String) });

    await new Promise((done) => setTimeout(done, 5));
    await service.verify(id);
    const after = await page();
    // A verdict changes the photo, not the job revision (Appendix A10): the photo's updatedAt shows it.
    expect(after.revision).toBe(before.revision);
    const photoAfter = after.photos.find((p: { id: string }) => p.id === id);
    expect(photoAfter.status).not.toBe('PENDING');
    expect(Date.parse(photoAfter.updatedAt)).toBeGreaterThan(Date.parse(photoBefore.updatedAt));

    const list = (await http().get('/verifi/jobs').set('Authorization', a.auth.leader).expect(200)).body.rows;
    expect(list[0]).toMatchObject({ id: job.id, revision: after.revision, updatedAt: expect.any(String) });
    const dispatches = (await http().get('/verifi/dispatches?date=2026-12-14').set('Authorization', a.auth.leader).expect(200)).body.rows;
    expect(dispatches.find((r: { verifiJob: { id: string } | null }) => r.verifiJob?.id === job.id).verifiJob).toMatchObject({ revision: after.revision, updatedAt: expect.any(String) });
  });

  it('re-checks on request, but never a photo an administrator sent back', async () => {
    const job = await startedJob();
    const id = await upload(job.id);
    await service.verify(id);
    const res = await http().post(`/verifi/photos/${id}/verify`).set('Authorization', a.auth.member).expect(200);
    expect(res.body).toEqual({ id, status: 'PENDING' });
    expect(await prisma.auditLog.count({ where: { action: 'verifi.PHOTO_VERIFICATION_REQUESTED', entityId: id } })).toBe(1);

    await prisma.verifiReviewDecision.create({ data: { tenantId: a.id, jobId: job.id, photoId: id, decision: 'RETAKE_REQUIRED', reason: 'Blurred', createdById: a.ids.admin } });
    const refused = await http().post(`/verifi/photos/${id}/verify`).set('Authorization', a.auth.leader).expect(409);
    expect(refused.body.message).toBe('An administrator asked for this photo to be retaken. Take a new one.');
    await http().post(`/verifi/photos/${id}/verify`).set('Authorization', a.auth.other).expect(404);
  });

  it('keeps a plan download speed in Settings → Reference data: optional, a whole number above 0, clearable', async () => {
    const plans = (method: 'post' | 'patch', path: string, body: object) => http()[method](`/plans${path}`).set('Authorization', a.auth.admin).send(body);
    const created = (await plans('post', '', { family: 'Fiber', name: 'Fiber 200', downloadMbps: 200 }).expect(201)).body;
    expect(created.downloadMbps).toBe(200);
    expect((await plans('post', '', { family: 'Fiber', name: 'Fiber none' }).expect(201)).body.downloadMbps).toBeNull();
    for (const bad of [0, -5, 1.5, 'fast']) await plans('post', '', { family: 'Fiber', name: `Bad ${String(bad)}`, downloadMbps: bad }).expect(400);
    expect((await plans('patch', `/${created.id}`, { downloadMbps: 300 }).expect(200)).body.downloadMbps).toBe(300);
    expect((await plans('patch', `/${created.id}`, { points: 2 }).expect(200)).body.downloadMbps).toBe(300);
    expect((await plans('patch', `/${created.id}`, { downloadMbps: null }).expect(200)).body.downloadMbps).toBeNull();
    const listed = (await http().get('/plans').set('Authorization', a.auth.admin).expect(200)).body;
    expect(listed.find((p: { id: string }) => p.id === created.id)).toMatchObject({ downloadMbps: null });
  });

  it('shows the plan speed on the job page, and "not recorded" when the plan has none', async () => {
    const withSpeed = await startedJob({ planMbps: 200 });
    expect((await http().get(`/verifi/jobs/${withSpeed.id}`).set('Authorization', a.auth.leader).expect(200)).body).toMatchObject({ requiredDownloadMbps: 200, jobOrder: { planMbps: 200 } });
    const without = await startedJob({ planMbps: 0 });
    expect((await http().get(`/verifi/jobs/${without.id}`).set('Authorization', a.auth.leader).expect(200)).body.requiredDownloadMbps).toBeNull();
  });
});

describe('VeriFi verification with AI off (M7)', () => {
  it('never polls, so photos stay PENDING', async () => {
    const app = await createApp();
    try {
      const processor = app.get(VerificationProcessor);
      expect((processor as unknown as { timer?: unknown }).timer).toBeUndefined();
    } finally {
      await app.close();
    }
  });
});
