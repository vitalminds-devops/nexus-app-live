import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');

describe('tools and technician declarations (Phase 4, I-F15)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let stock: string;
  let tech: string;
  let otherTech: string;
  let dispatcher: string;
  let techB: string;
  let tool: string;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  beforeEach(async () => {
    await resetDb(prisma);
    const root = await createSuperAdmin(prisma);
    const tenantA = (await createTenant(prisma, root.id)).id;
    const tenantB = (await createTenant(prisma, root.id)).id;
    stock = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'INVENTORY_STAFF' }));
    tech = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'TECHNICIAN' }));
    otherTech = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'TECHNICIAN' }));
    dispatcher = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'DISPATCH' }));
    techB = await bearer(app, await createUser(prisma, { tenantId: tenantB, role: 'TECHNICIAN' }));
    tool = (await http().post('/tools').set('Authorization', stock).send({ name: 'Fusion splicer', totalQty: 3, availableQty: 3 }).expect(201)).body.id;
  });

  const http = () => request(app.getHttpServer());
  const declare = (auth: string, items: unknown, file: Buffer | null = PNG) => {
    const req = http().post('/tool-declarations').set('Authorization', auth).field('category', 'SLI_SLR').field('items', JSON.stringify(items));
    return file ? req.attach('files', file, 'tools.png') : req;
  };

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
});
