import type { INestApplication } from '@nestjs/common';
import { StorageDisk } from '@nestjs/storage';
import { buffer } from 'node:stream/consumers';
import request from 'supertest';
import { vi } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, deferred, resetDb } from './helpers.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
const SECOND_PNG = Buffer.concat([PNG, Buffer.from('second evidence')]);

describe('tools and technician declarations (Phase 4, I-F15)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let disk: StorageDisk;
  let stock: string;
  let tech: string;
  let otherTech: string;
  let dispatcher: string;
  let techB: string;
  let tool: string;
  let root: string;
  let tenantA: string;
  let tenantB: string;
  let techId: string;
  let otherTechId: string;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    disk = app.get(StorageDisk);
  });
  afterAll(() => app.close());

  beforeEach(async () => {
    await resetDb(prisma);
    const superAdmin = await createSuperAdmin(prisma);
    root = await bearer(app, superAdmin);
    tenantA = (await createTenant(prisma, superAdmin.id)).id;
    tenantB = (await createTenant(prisma, superAdmin.id)).id;
    stock = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'INVENTORY_STAFF' }));
    const techUser = await createUser(prisma, { tenantId: tenantA, role: 'TECHNICIAN' });
    const otherTechUser = await createUser(prisma, { tenantId: tenantA, role: 'TECHNICIAN' });
    techId = techUser.id;
    otherTechId = otherTechUser.id;
    tech = await bearer(app, techUser);
    otherTech = await bearer(app, otherTechUser);
    dispatcher = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'DISPATCH' }));
    techB = await bearer(app, await createUser(prisma, { tenantId: tenantB, role: 'TECHNICIAN' }));
    tool = (await http().post('/tools').set('Authorization', stock).send({ name: 'Fusion splicer', totalQty: 3, availableQty: 3 }).expect(201)).body.id;
  });

  const http = () => request(app.getHttpServer());
  const declare = (auth: string, items: unknown, file: Buffer | null = PNG) => {
    const req = http().post('/tool-declarations').set('Authorization', auth).field('category', 'SLI_SLR').field('items', JSON.stringify(items));
    return file ? req.attach('files', file, 'tools.png') : req;
  };
  const submitEvidence = () => declare(tech, [{ toolId: tool, good: 1 }]).attach('files', SECOND_PNG, 'second.png');

  async function evidenceBytes(declarationId: string, files: { id: string; originalName: string }[]) {
    expect(files.map((file) => file.originalName).sort((a, b) => a.localeCompare(b))).toEqual(['second.png', 'tools.png']);
    for (const file of files) {
      const path = `/tool-declarations/${declarationId}/files/${file.id}`;
      const download = await http().get(path).set('Authorization', stock).buffer(true).expect(200);
      expect(download.body).toEqual(file.originalName === 'tools.png' ? PNG : SECOND_PNG);
      await http().get(path).set('Authorization', techB).expect(404);
      await http().get(path).set('Authorization', otherTech).expect(404);
    }
  }

  it.each([1, 2])('publishes no declaration when evidence upload %i fails and permits an ordinary retry', async (failedUpload) => {
    const entered = deferred<void>();
    const release = deferred<void>();
    const put = disk.put.bind(disk);
    let writes = 0;
    const fault = vi.spyOn(disk, 'put').mockImplementation(async (...args) => {
      const saved = await put(...args);
      if (++writes === failedUpload) {
        entered.resolve();
        await release.promise;
        throw new Error('Evidence storage acknowledgement failed');
      }
      return saved;
    });
    const submission = submitEvidence().then((res) => res);
    let visibleWhileUploading: unknown;
    try {
      await Promise.race([entered.promise, submission.then(() => { throw new Error('Upload completed before storage fault'); })]);
      visibleWhileUploading = (await http().get('/tool-declarations').set('Authorization', stock).expect(200)).body;
    } finally {
      release.resolve();
      await submission;
      fault.mockRestore();
    }
    expect((await submission).status).toBe(500);
    expect(visibleWhileUploading).toEqual([]);
    expect(await prisma.toolDeclaration.count()).toBe(0);
    expect(await prisma.toolDeclarationItem.count()).toBe(0);
    expect(await prisma.file.count({ where: { ownerType: 'TOOL_DECLARATION' } })).toBe(0);
    expect((await disk.list({ prefix: `${tenantA}/` })).entries).toEqual([]);

    const { body } = await submitEvidence().expect(201);
    expect(await prisma.toolDeclaration.count()).toBe(1);
    expect(await prisma.toolDeclarationItem.count()).toBe(1);
    const metadata = await prisma.file.findMany({ where: { tenantId: tenantA, ownerId: body.id }, orderBy: { originalName: 'asc' } });
    expect(metadata.map(({ originalName, sizeBytes }) => [originalName, sizeBytes])).toEqual([
      ['second.png', SECOND_PNG.length], ['tools.png', PNG.length],
    ]);
    await evidenceBytes(body.id, body.files);
  });

  it('preserves declaration evidence when the commit succeeds after the acknowledgement is lost', async () => {
    const ready = deferred<number>();
    const release = deferred<void>();
    const transact = prisma.$transaction.bind(prisma);
    let publishing: Promise<unknown> | undefined;
    const fault = vi.spyOn(prisma, '$transaction').mockImplementationOnce((operation, options) => {
      publishing = transact(async (tx) => {
        const result = await operation(tx);
        const [{ pid }] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
        ready.resolve(pid);
        await release.promise;
        return result;
      }, options);
      return Promise.race([publishing, ready.promise.then(() => { throw new Error('Declaration commit acknowledgement lost'); })]);
    });
    const submission = submitEvidence().then((res) => res);
    try {
      const pid = await Promise.race([ready.promise, submission.then(() => { throw new Error('Declaration published outside an explicit transaction'); })]);
      await vi.waitFor(async () => {
        const [{ blocked }] = await prisma.$queryRaw<{ blocked: boolean }[]>`
          SELECT EXISTS (
            SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND pid <> pg_backend_pid()
              AND query LIKE '%pg_advisory_xact_lock%' AND ${pid}::int = ANY(pg_blocking_pids(pid))
          ) AS blocked`;
        expect(blocked).toBe(true);
      }, { timeout: 3_000 });
      release.resolve();
      expect((await submission).status).toBe(500);
      await publishing;
      const saved = await prisma.toolDeclaration.findFirstOrThrow({ where: { tenantId: tenantA } });
      const { body } = await http().get(`/tool-declarations/${saved.id}`).set('Authorization', stock).expect(200);
      await evidenceBytes(saved.id, body.files);
      const objects = (await disk.list({ prefix: `${tenantA}/` })).entries;
      const bytes = await Promise.all(objects.map(async ({ key }) => buffer((await disk.get(key)).body)));
      expect(bytes).toHaveLength(2);
      expect(bytes).toEqual(expect.arrayContaining([PNG, SECOND_PNG]));
    } finally {
      release.resolve();
      await Promise.allSettled([publishing, submission]);
      fault.mockRestore();
    }
  });

  it('keeps tool counts with warehouse staff; technicians read the list', async () => {
    await http().post('/tools').set('Authorization', tech).send({ name: 'X' }).expect(403);
    await http().post('/tools').set('Authorization', stock).send({ name: 'x', totalQty: -1 }).expect(400);
    expect((await http().get('/tools').set('Authorization', tech).expect(200)).body).toHaveLength(1);
  });

  it('needs items, valid counts, known tools and an attachment', async () => {
    await declare(tech, [{ toolId: tool, good: 1 }], null).expect(400);
    await declare(tech, []).expect(400);
    await declare(tech, [{ toolId: tool, good: -1 }]).expect(400);
    await declare(tech, [{ toolId: '00000000-0000-7000-8000-000000000000', good: 1 }]).expect(400);
    await declare(tech, [{ toolId: tool, good: 1 }], Buffer.from('not an image')).expect(400);
    await declare(dispatcher, [{ toolId: tool, good: 1 }]).expect(403);
    await declare(techB, [{ toolId: tool, good: 1 }]).expect(400);
    expect(await prisma.toolDeclaration.count()).toBe(0);
  });

  it('shows technicians their own declarations, staff all of them, with private files', async () => {
    const res = await declare(tech, [{ toolId: tool, good: 2, defective: 1 }]).expect(201);
    expect(res.body).toMatchObject({ category: 'SLI_SLR', items: [{ good: 2, defective: 1, missing: 0 }], files: [{ mimeType: 'image/png' }] });
    const { id, files } = res.body;

    expect((await http().get('/tool-declarations').set('Authorization', otherTech).expect(200)).body).toEqual([]);
    await http().get(`/tool-declarations/${id}`).set('Authorization', otherTech).expect(404);
    await http().get(`/tool-declarations/${id}/files/${files[0].id}`).set('Authorization', otherTech).expect(404);
    expect((await http().get('/tool-declarations').set('Authorization', stock).expect(200)).body).toHaveLength(1);
    await http().get(`/tool-declarations/${id}/files/${files[0].id}`).set('Authorization', dispatcher).buffer(true).expect(200);
    expect((await http().get('/tool-declarations').set('Authorization', techB).expect(200)).body).toEqual([]);
  });

  it('lets a technician withdraw their own declaration in the same month only', async () => {
    const { id } = (await declare(tech, [{ toolId: tool, good: 1 }]).expect(201)).body;
    await http().delete(`/tool-declarations/${id}`).set('Authorization', otherTech).expect(404);
    await http().delete(`/tool-declarations/${id}`).set('Authorization', stock).expect(403);

    await prisma.toolDeclaration.update({ where: { id }, data: { createdAt: new Date(Date.now() - 62 * 86_400_000) } });
    await http().delete(`/tool-declarations/${id}`).set('Authorization', tech).expect(409);
    await prisma.toolDeclaration.update({ where: { id }, data: { createdAt: new Date() } });
    await http().delete(`/tool-declarations/${id}`).set('Authorization', tech).expect(204);
    expect((await prisma.toolDeclaration.findUniqueOrThrow({ where: { id } })).deletedAt).not.toBeNull();
    await http().get(`/tool-declarations/${id}`).set('Authorization', tech).expect(404);
  });

  it('filters the staff list by technician and, for SUPER_ADMIN, by tenant', async () => {
    await declare(tech, [{ toolId: tool, good: 1 }]).expect(201);
    await declare(otherTech, [{ toolId: tool, good: 2 }]).expect(201);
    const list = (auth: string, query = '') => http().get(`/tool-declarations${query}`).set('Authorization', auth).expect(200);

    expect((await list(stock, `?technicianId=${techId}`)).body).toMatchObject([{ technician: { id: techId } }]);
    expect((await list(root)).body).toHaveLength(2);
    expect((await list(root, `?tenantId=${tenantA}`)).body).toHaveLength(2);
    expect((await list(root, `?tenantId=${tenantB}`)).body).toEqual([]);
    // Only SUPER_ADMIN picks a tenant; anyone else stays on their own.
    expect((await list(stock, `?tenantId=${tenantB}`)).body).toHaveLength(2);
  });

  it('lists the technicians to filter by: the tenant for staff, only themselves for a technician', async () => {
    const ids = async (auth: string, query = '') => (await http().get(`/tool-declarations/technicians${query}`).set('Authorization', auth).expect(200)).body.map((u: { id: string }) => u.id);
    expect((await ids(stock)).sort()).toEqual([techId, otherTechId].sort());
    expect(await ids(dispatcher)).toHaveLength(2);
    expect(await ids(tech)).toEqual([techId]);
    expect(await ids(root, `?tenantId=${tenantB}`)).toHaveLength(1);
    expect(await ids(stock, `?tenantId=${tenantB}`)).toHaveLength(2);
  });
});
