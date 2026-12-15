import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createTenant, createUser } from './helpers.js';

export const DAY = '2026-12-14';

type Person = 'admin' | 'dispatch' | 'leader' | 'member' | 'driver' | 'other';
export type JobOrderEnd = 'DISPATCHED' | 'FOC_INSTALLED' | 'ACTIVATED' | 'RESOLVED' | 'PENDING' | 'CANCELLED' | 'RESCHEDULED';

export interface VerifiTenant {
  id: string;
  auth: Record<Person, string>;
  ids: Record<Person, string>;
  customerId: string;
}

/** A tenant with an admin, a dispatcher and four technicians (leader, member, driver, another team's leader). */
export async function verifiTenant(app: INestApplication, prisma: PrismaService, rootId: string): Promise<VerifiTenant> {
  const id = (await createTenant(prisma, rootId)).id;
  const roles = { admin: 'ADMIN', dispatch: 'DISPATCH', leader: 'TECHNICIAN', member: 'TECHNICIAN', driver: 'TECHNICIAN', other: 'TECHNICIAN' } as const;
  const users: Record<string, Awaited<ReturnType<typeof createUser>>> = Object.fromEntries(
    await Promise.all(Object.entries(roles).map(async ([k, role]) => [k, await createUser(prisma, { tenantId: id, role })])),
  );
  const auth = Object.fromEntries(await Promise.all(Object.entries(users).map(async ([k, u]) => [k, await bearer(app, u)]))) as VerifiTenant['auth'];
  const ids = Object.fromEntries(Object.entries(users).map(([k, u]) => [k, u.id])) as VerifiTenant['ids'];
  const customerId = (await request(app.getHttpServer()).post('/customers').set('Authorization', auth.admin).send({ firstName: 'Fe', lastName: 'Field' }).expect(201)).body.id;
  return { id, auth, ids, customerId };
}

/** A job order made through the API, then given `type`, with one dispatch row on `day` (leader + member + driver). */
export async function dispatchedJobOrder(
  app: INestApplication,
  prisma: PrismaService,
  t: VerifiTenant,
  opts: { type?: 'ACTIVATION' | 'REPAIR' | 'VISIT'; end?: JobOrderEnd; day?: string; leader?: string; group?: string | null; sequence?: number | null; at?: Date } = {},
) {
  const jo = (await request(app.getHttpServer()).post('/job-orders').set('Authorization', t.auth.dispatch).send({ customerId: t.customerId, type: 'REPAIR' }).expect(201)).body;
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
  // As Nexus keeps them: DISPATCHED while the attempt is open, else the attempt's outcome.
  await prisma.jobOrder.update({ where: { id: jo.id }, data: { status: opts.end ?? 'DISPATCHED' } });
  return { id: jo.id as string, joNumber: jo.joNumber as string };
}

/** A stored photo row (and its two file rows) on a VeriFi job, for tests that need evidence before M6's upload. */
export async function verifiPhoto(
  prisma: PrismaService,
  job: { id: string; tenantId: string; jobOrderId: string },
  userId: string,
  category: string,
  status: 'PENDING' | 'PASSED' | 'FAILED' | 'RETAKE_REQUIRED' = 'PASSED',
) {
  const file = () =>
    prisma.file.create({
      data: {
        tenantId: job.tenantId, ownerType: 'JOB_ORDER', ownerId: job.jobOrderId, kind: 'JO_EVIDENCE', originalName: 'p.jpg', mimeType: 'image/jpeg',
        sizeBytes: 1, sha256: 'x', storageKey: `${job.tenantId}/${crypto.randomUUID()}`, createdById: userId, updatedById: userId,
      },
    });
  const [original, thumbnail] = await Promise.all([file(), file()]);
  return prisma.verifiPhoto.create({
    data: {
      tenantId: job.tenantId, jobId: job.id, category, clientId: crypto.randomUUID(), fileId: original.id, thumbnailFileId: thumbnail.id,
      sha256: 'x', width: 640, height: 480, capturedAt: new Date(), status, createdById: userId, updatedById: userId,
    },
  });
}
