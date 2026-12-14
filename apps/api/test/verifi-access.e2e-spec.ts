import { Controller, Get, Module, Param, ParseUUIDPipe, UseFilters, UseGuards, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Permission } from '../src/auth/decorators.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { CurrentVerifiUser } from '../src/verifi/access/current-verifi-user.decorator.js';
import { VerifiAccessModule } from '../src/verifi/access/verifi-access.module.js';
import { VerifiAuthGuard } from '../src/verifi/access/verifi-auth.guard.js';
import { VerifiJobAccessService } from '../src/verifi/access/verifi-job-access.service.js';
import type { VerifiUser } from '../src/verifi/ports/current-user.port.js';
import { VerifiExceptionFilter } from '../src/verifi/shared/verifi-exception.filter.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';

// Test-only routes: the real guards, permission and error mapping in front of VerifiJobAccessService (M3 has no VeriFi endpoints yet).
@Controller('verifi-access-probe')
@UseGuards(VerifiAuthGuard)
@UseFilters(VerifiExceptionFilter)
class VerifiAccessProbe {
  constructor(private readonly access: VerifiJobAccessService) {}

  @Permission('VERIFI', 'R')
  @Get('jobs/:id')
  job(@Param('id', ParseUUIDPipe) id: string, @CurrentVerifiUser() user: VerifiUser) {
    return this.access.accessibleJob(id, user);
  }

  @Permission('VERIFI', 'R')
  @Get('photos/:id')
  photo(@Param('id', ParseUUIDPipe) id: string, @CurrentVerifiUser() user: VerifiUser) {
    return this.access.accessiblePhoto(id, user);
  }

  @Permission('VERIFI', 'R')
  @Get('sars/:id')
  sar(@Param('id', ParseUUIDPipe) id: string, @CurrentVerifiUser() user: VerifiUser) {
    return this.access.accessibleSar(id, user);
  }
}

@Module({ imports: [VerifiAccessModule], controllers: [VerifiAccessProbe] })
class VerifiAccessProbeModule {}

interface Seeded {
  tenantId: string;
  ids: { job: string; photo: string; sar: string };
  auth: Record<'admin' | 'dispatch' | 'leader' | 'member' | 'driver' | 'outsider' | 'sales', string>;
  users: Record<'leader', string>;
}

describe('VeriFi access (M3)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Seeded;
  let b: Seeded;
  let root: string;
  const http = () => request(app.getHttpServer());
  const probe = (auth: string, kind: 'jobs' | 'photos' | 'sars', id: string) =>
    http().get(`/verifi-access-probe/${kind}/${id}`).set('Authorization', auth);
  const all = (s: Seeded) => [['jobs', s.ids.job], ['photos', s.ids.photo], ['sars', s.ids.sar]] as const;

  async function seed(rootId: string): Promise<Seeded> {
    const tenantId = (await createTenant(prisma, rootId)).id;
    const make = (role: 'ADMIN' | 'DISPATCH' | 'TECHNICIAN' | 'SALES_AGENT') => createUser(prisma, { tenantId, role });
    const [admin, dispatch, leader, member, driver, outsider, sales] = await Promise.all([
      make('ADMIN'), make('DISPATCH'), make('TECHNICIAN'), make('TECHNICIAN'), make('TECHNICIAN'), make('TECHNICIAN'), make('SALES_AGENT'),
    ]);
    const auth = Object.fromEntries(
      await Promise.all(Object.entries({ admin, dispatch, leader, member, driver, outsider, sales }).map(async ([k, u]) => [k, await bearer(app, u)])),
    ) as Seeded['auth'];

    const customer = (await http().post('/customers').set('Authorization', auth.admin).send({ firstName: 'Fe', lastName: 'Field' }).expect(201)).body;
    const jobOrderId = (await http().post('/job-orders').set('Authorization', auth.dispatch).send({ customerId: customer.id, type: 'REPAIR' }).expect(201)).body.id;
    const crew = (await http().post('/crews').set('Authorization', auth.dispatch)
      .send({ name: 'Crew', leaderId: leader.id, memberIds: [member.id], driverId: driver.id }).expect(201)).body;
    await http().post(`/job-orders/${jobOrderId}/transitions`).set('Authorization', auth.dispatch).send({ to: 'DISPATCHED', crewId: crew.id }).expect(200);

    const job = await prisma.verifiJob.create({
      data: { tenantId, jobOrderId, installationType: 'Repair', scenarios: {}, createdById: leader.id, updatedById: leader.id },
    });
    const file = (n: number) => prisma.file.create({
      data: {
        tenantId, ownerType: 'JOB_ORDER', ownerId: jobOrderId, kind: 'JO_EVIDENCE', originalName: `p${n}.jpg`, mimeType: 'image/jpeg',
        sizeBytes: 1, sha256: 'x', storageKey: `${tenantId}/${crypto.randomUUID()}`, createdById: leader.id, updatedById: leader.id,
      },
    });
    const [original, thumbnail] = await Promise.all([file(1), file(2)]);
    const photo = await prisma.verifiPhoto.create({
      data: {
        tenantId, jobId: job.id, category: 'POWER_NIU', clientId: crypto.randomUUID(), fileId: original.id, thumbnailFileId: thumbnail.id,
        sha256: 'x', width: 640, height: 480, capturedAt: new Date(), createdById: leader.id, updatedById: leader.id,
      },
    });
    const sar = await prisma.serviceAcceptanceReport.create({ data: { tenantId, jobOrderId, number: `SAR-${tenantId.slice(0, 8)}` } });
    return { tenantId, ids: { job: job.id, photo: photo.id, sar: sar.id }, auth, users: { leader: leader.id } };
  }

  beforeAll(async () => {
    app = await createApp([], {}, [VerifiAccessProbeModule]);
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await resetDb(prisma);
    const superAdmin = await createSuperAdmin(prisma);
    root = await bearer(app, superAdmin);
    a = await seed(superAdmin.id);
    b = await seed(superAdmin.id);
  });

  it('lets the leader and members of a dispatch reach the job, its photos and its SAR', async () => {
    for (const who of ['leader', 'member'] as const)
      for (const [kind, id] of all(a)) {
        const res = await probe(a.auth[who], kind, id).expect(200);
        expect(res.body).toEqual({ id: a.ids.job, tenantId: a.tenantId, jobOrderId: expect.any(String) });
      }
  });

  it('answers 404 to a driver alone and to another team', async () => {
    for (const who of ['driver', 'outsider'] as const)
      for (const [kind, id] of all(a)) {
        const res = await probe(a.auth[who], kind, id).expect(404);
        expect(res.body).toEqual({ statusCode: 404, message: 'Job not found.' });
      }
  });

  it('lets VeriFi admins (ADMIN, DISPATCH) of the tenant and a Super Administrator reach every job', async () => {
    for (const auth of [a.auth.admin, a.auth.dispatch, root]) for (const [kind, id] of all(a)) await probe(auth, kind, id).expect(200);
    for (const [kind, id] of all(b)) await probe(root, kind, id).expect(200);
  });

  it("answers 404 to another tenant's job, photo and SAR ids, for admins and technicians alike", async () => {
    for (const auth of [b.auth.admin, b.auth.dispatch, b.auth.leader])
      for (const [kind, id] of all(a)) await probe(auth, kind, id).expect(404);
    for (const auth of [a.auth.admin, a.auth.leader])
      for (const [kind, id] of all(b)) await probe(auth, kind, id).expect(404);
  });

  it('answers 404 to an unknown id', async () => {
    for (const kind of ['jobs', 'photos', 'sars'] as const) await probe(a.auth.admin, kind, crypto.randomUUID()).expect(404);
  });

  it('refuses a role without VeriFi permission (403) and a tenant restriction on VERIFI (403)', async () => {
    await probe(a.auth.sales, 'jobs', a.ids.job).expect(403);
    await prisma.roleModuleRestriction.create({ data: { tenantId: a.tenantId, role: 'TECHNICIAN', module: 'VERIFI', createdById: a.users.leader } });
    await probe(a.auth.leader, 'jobs', a.ids.job).expect(403);
  });

  it('refuses an inactive technician', async () => {
    await prisma.user.update({ where: { id: a.users.leader }, data: { isActive: false } });
    await probe(a.auth.leader, 'jobs', a.ids.job).expect(401);
  });
});
