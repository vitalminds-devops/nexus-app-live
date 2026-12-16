import type { INestApplication } from '@nestjs/common';
import { StorageDisk } from '@nestjs/storage';
import { createHash, randomBytes } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createApp, createSuperAdmin, resetDb } from './helpers.js';
import { dispatchedJobOrder, verifiTenant } from './verifi-fixtures.js';

// Its own app: VERIFI_MAX_UPLOAD_MB is read once, when the API starts.
describe('VeriFi upload size limit (M6)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    vi.stubEnv('VERIFI_MAX_UPLOAD_MB', '1');
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it('refuses a photo larger than VERIFI_MAX_UPLOAD_MB and stores nothing', async () => {
    await resetDb(prisma);
    const t = await verifiTenant(app, prisma, (await createSuperAdmin(prisma)).id);
    const jo = await dispatchedJobOrder(app, prisma, t, { type: 'ACTIVATION' });
    const { id } = (await request(app.getHttpServer()).post(`/verifi/job-orders/${jo.id}/open`).set('Authorization', t.auth.leader).expect(200)).body;

    // Random noise barely compresses: a 1000×1000 JPEG at quality 100 is well over 1 MB.
    const noise = await sharp(randomBytes(1000 * 1000 * 3), { raw: { width: 1000, height: 1000, channels: 3 } }).jpeg({ quality: 100 }).toBuffer();
    expect(noise.length).toBeGreaterThan(1024 * 1024);
    const put = vi.spyOn(app.get(StorageDisk), 'put');

    const send = (bytes: Buffer) =>
      request(app.getHttpServer())
        .post(`/verifi/jobs/${id}/photos`)
        .set('Authorization', t.auth.leader)
        .field('category', 'MODEM_SERIAL')
        .field('clientId', crypto.randomUUID())
        .field('capturedAt', new Date().toISOString())
        .field('sha256', createHash('sha256').update(bytes).digest('hex'))
        .attach('photo', bytes, { filename: 'photo.jpg', contentType: 'image/jpeg' });

    const res = await send(noise).expect(400);
    expect(res.body.message).toBe('The photo is larger than 1 MB.');
    expect(put).not.toHaveBeenCalled();
    expect([await prisma.file.count(), await prisma.verifiPhoto.count()]).toEqual([0, 0]);

    // Under the limit is accepted.
    const small = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#777' } }).jpeg().toBuffer();
    await send(small).expect(201);
  });
});
