import type { INestApplication } from '@nestjs/common';
import { StorageDisk } from '@nestjs/storage';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createApp, createSuperAdmin, resetDb } from './helpers.js';
import { dispatchedJobOrder, verifiTenant, type VerifiTenant } from './verifi-fixtures.js';

const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const jpeg = (width = 1600, height = 1200, shade = 120) =>
  sharp({ create: { width, height, channels: 3, background: { r: shade, g: shade, b: shade } } }).jpeg().toBuffer();

describe('VeriFi photos and files (M6)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let disk: StorageDisk;
  let photoBytes: Buffer;
  let a: VerifiTenant;
  let b: VerifiTenant;
  const http = () => request(app.getHttpServer());

  async function job(type: 'ACTIVATION' | 'REPAIR' = 'ACTIVATION', t: VerifiTenant = a) {
    const jo = await dispatchedJobOrder(app, prisma, t, { type });
    const { id } = (await http().post(`/verifi/job-orders/${jo.id}/open`).set('Authorization', t.auth.leader).expect(200)).body;
    return id as string;
  }

  /** Sends a photo like the phone does. `overrides` replace any multipart field; `bytes`/`type` the file. */
  function upload(auth: string, jobId: string, fields: Record<string, string> = {}, file?: { bytes?: Buffer; type?: string }) {
    const bytes = file?.bytes ?? photoBytes;
    const body = { category: 'MODEM_SERIAL', clientId: crypto.randomUUID(), capturedAt: new Date().toISOString(), sha256: sha(bytes), latitude: '13.41', longitude: '121.18', locationAccuracy: '8', ...fields };
    let req = http().post(`/verifi/jobs/${jobId}/photos`).set('Authorization', auth);
    for (const [k, v] of Object.entries(body)) req = req.field(k, v);
    return req.attach('photo', bytes, { filename: 'photo.jpg', contentType: file?.type ?? 'image/jpeg' });
  }

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    disk = app.get(StorageDisk);
    photoBytes = await jpeg();
  });
  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetDb(prisma);
    const root = await createSuperAdmin(prisma);
    a = await verifiTenant(app, prisma, root.id);
    b = await verifiTenant(app, prisma, root.id);
  });

  describe('upload', () => {
    it('stores the photo and its thumbnail privately, starts the job and answers without storage keys or URLs', async () => {
      const id = await job();
      const res = await upload(a.auth.leader, id).expect(201);
      expect(res.body).toMatchObject({ jobId: id, category: 'MODEM_SERIAL', status: 'PENDING', active: true, width: 1600, height: 1200, latitude: 13.41, longitude: 121.18 });
      const text = JSON.stringify(res.body);
      for (const leak of ['storageKey', 'fileId', 'thumbnailFileId', a.id, 'http', 'sha256']) expect(text).not.toContain(leak);

      expect(await prisma.verifiJob.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'IN_PROGRESS', revision: 1 });
      const files = await prisma.file.findMany({ where: { ownerType: 'VERIFI_JOB', ownerId: id }, orderBy: { kind: 'asc' } });
      expect(files.map((f) => [f.kind, f.mimeType])).toEqual([['VERIFI_PHOTO', 'image/jpeg'], ['VERIFI_PHOTO_THUMBNAIL', 'image/webp']]);
      for (const f of files) expect(await disk.exists(f.storageKey)).toBe(true);
      expect(await prisma.auditLog.count({ where: { action: 'verifi.PHOTO_UPLOADED', entityId: res.body.id } })).toBe(1);
      await upload(a.auth.admin, id).expect(403);
    });

    it('returns the same photo when the phone sends it again, and refuses its id on another job', async () => {
      const [first, second] = [await job(), await job()];
      const clientId = crypto.randomUUID();
      const sent = (await upload(a.auth.leader, first, { clientId }).expect(201)).body;
      expect((await upload(a.auth.member, first, { clientId }).expect(201)).body).toEqual(sent);
      expect(await prisma.verifiPhoto.count()).toBe(1);
      const res = await upload(a.auth.leader, second, { clientId }).expect(409);
      expect(res.body.message).toBe('Upload identifier already used.');
    });

    it('refuses a wrong type, a non-image and a too-small image', async () => {
      const id = await job();
      expect((await upload(a.auth.leader, id, {}, { type: 'image/png' }).expect(400)).body.message).toBe('Choose a JPG, PNG or WebP image.');
      const pdf = Buffer.from('%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n');
      expect((await upload(a.auth.leader, id, {}, { bytes: pdf }).expect(400)).body.message).toBe('Choose a JPG, PNG or WebP image.');
      expect((await upload(a.auth.leader, id, {}, { bytes: await jpeg(300, 200) }).expect(400)).body.message).toBe('The photo must be at least 320×240 pixels.');
      // Location: both or neither (a photo taken without a fix is still accepted).
      await upload(a.auth.leader, id, { latitude: '', longitude: '', locationAccuracy: '' }).expect(201);
      await upload(a.auth.leader, id, { longitude: '' }).expect(400);
      await upload(a.auth.leader, id, { sha256: 'abc' }).expect(400);
      await upload(a.auth.leader, id, { clientId: 'not-a-uuid' }).expect(400);
    });

    it('answers 422 to a photo that changed after it was taken, and stores nothing', async () => {
      const id = await job();
      const put = vi.spyOn(disk, 'put');
      const res = await upload(a.auth.leader, id, { sha256: sha(Buffer.from('another photo')) }).expect(422);
      expect(res.body.message).toBe('This photo changed after it was taken. Take it again.');
      expect(put).not.toHaveBeenCalled();
      expect([await prisma.file.count(), await prisma.verifiPhoto.count()]).toEqual([0, 0]);
      expect((await prisma.verifiJob.findUniqueOrThrow({ where: { id } })).revision).toBe(0);
    });

    it('deletes the stored bytes when the transaction fails', async () => {
      const id = await job();
      const real = disk.put.bind(disk);
      const keys: string[] = [];
      vi.spyOn(disk, 'put').mockImplementation(async (key, ...rest) => {
        keys.push(key);
        if (keys.length === 2) throw new Error('Test storage failure on the thumbnail');
        return real(key, ...rest);
      });
      await upload(a.auth.leader, id).expect(500);
      expect(keys).toHaveLength(2);
      for (const key of keys) expect(await disk.exists(key)).toBe(false);
      expect([await prisma.file.count(), await prisma.verifiPhoto.count()]).toEqual([0, 0]);
      expect((await prisma.verifiJob.findUniqueOrThrow({ where: { id } })).status).toBe('ASSIGNED');
    });

    it('accepts only categories the job requires', async () => {
      const id = await job();
      for (const category of ['SUPPORTING_DOCS', 'SIGNED_SAR', 'SELFIE']) {
        const res = await upload(a.auth.leader, id, { category }).expect(400);
        expect(res.body.message).toBe('This category is not required for this job.');
      }
      await upload(a.auth.leader, await job('REPAIR'), { category: 'MODEM_SERIAL' }).expect(400);
      await upload(a.auth.leader, id, { category: 'SPEED_TEST' }).expect(201);
    });

    it('allows three photos per category, then only replacements', async () => {
      const id = await job();
      for (let i = 0; i < 3; i++) await upload(a.auth.leader, id).expect(201);
      const res = await upload(a.auth.leader, id).expect(409);
      expect(res.body.message).toBe('Only 3 photos are allowed here. Replace an existing photo instead.');
      const [oldest] = await prisma.verifiPhoto.findMany({ orderBy: { createdAt: 'asc' } });
      const replacement = (await upload(a.auth.leader, id, { replacesId: oldest.id }).expect(201)).body;
      expect(replacement.replacesId).toBe(oldest.id);
      expect((await prisma.verifiPhoto.findUniqueOrThrow({ where: { id: oldest.id } })).active).toBe(false);
      await upload(a.auth.leader, id, { replacesId: oldest.id }).expect(400);
      await upload(a.auth.leader, id, { category: 'NAP_POLE', replacesId: replacement.id }).expect(400);
    });

    it('allows three retakes per category; a retake an administrator asked for is not counted', async () => {
      const id = await job();
      let current = (await upload(a.auth.leader, id).expect(201)).body.id;
      for (let i = 0; i < 3; i++) current = (await upload(a.auth.leader, id, { replacesId: current }).expect(201)).body.id;
      const res = await upload(a.auth.leader, id, { replacesId: current }).expect(409);
      expect(res.body.message).toBe('All 3 retakes for this category are used. Contact your supervisor.');

      await prisma.verifiReviewDecision.create({ data: { tenantId: a.id, jobId: id, photoId: current, decision: 'RETAKE_REQUIRED', reason: 'Serial unreadable', createdById: a.ids.admin } });
      await prisma.verifiPhoto.update({ where: { id: current }, data: { status: 'RETAKE_REQUIRED' } });
      const asked = (await upload(a.auth.leader, id, { replacesId: current }).expect(201)).body.id;
      await upload(a.auth.leader, id, { replacesId: asked }).expect(409);
    });

    it('refuses an approved job, another team and another tenant', async () => {
      const id = await job();
      await prisma.verifiJob.update({ where: { id }, data: { status: 'APPROVED' } });
      expect((await upload(a.auth.leader, id).expect(409)).body.message).toBe('Start an editable job before uploading.');
      const open = await job();
      await upload(a.auth.other, open).expect(404);
      await upload(b.auth.leader, open).expect(404);
    });
  });

  describe('content and guidelines', () => {
    it('streams the original (audited) and the thumbnail privately, to the team and admins only', async () => {
      const id = await job();
      const bytes = await jpeg(1600, 1200, 90);
      const photo = (await upload(a.auth.leader, id, {}, { bytes }).expect(201)).body;
      const content = (auth: string, query = '') =>
        http().get(`/verifi/photos/${photo.id}/content${query}`).set('Authorization', auth).buffer(true).parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => done(null, Buffer.concat(chunks)));
        });

      const original = await content(a.auth.member).expect(200).expect('Content-Type', 'image/jpeg').expect('Cache-Control', 'private, no-store').expect('X-Content-Type-Options', 'nosniff');
      expect(Buffer.compare(original.body, bytes)).toBe(0);
      const thumb = await content(a.auth.admin, '?thumbnail=true').expect(200).expect('Content-Type', 'image/webp');
      expect((await sharp(thumb.body).metadata()).width).toBe(640);
      expect(await prisma.auditLog.count({ where: { action: 'verifi.PHOTO_VIEWED', entityId: photo.id } })).toBe(1);

      await content(a.auth.other).expect(404);
      await content(b.auth.admin).expect(404);
      await http().get(`/verifi/photos/${photo.id}/content`).expect(401);

      await prisma.verifiPhoto.update({ where: { id: photo.id }, data: { purgedAt: new Date() } });
      expect((await content(a.auth.leader).expect(410)).body.toString()).toContain('This photo was removed after the retention period.');
    });

    it('serves guideline images only to signed-in VeriFi users, by exact name', async () => {
      const get = (name: string, auth?: string) => {
        const req = http().get(`/verifi/guidelines/${name}`);
        return auth ? req.set('Authorization', auth) : req;
      };
      await get('02-modem-serial-number.png').expect(401);
      await get('02-modem-serial-number.png', a.auth.leader).expect(200).expect('Content-Type', 'image/png').expect('Cache-Control', 'private, no-store');
      await get('15-supporting-documents.png', a.auth.admin).expect(200);
      for (const bad of ['99-missing.png', '..%2F..%2Fpackage.json', '%2E%2E%2Fguidelines%2F02-modem-serial-number.png'])
        await get(bad, a.auth.leader).expect(404);
    });
  });
});
