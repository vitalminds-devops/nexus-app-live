import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

describe('tenants, users and role restrictions (0003, 0004)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let root: Awaited<ReturnType<typeof createSuperAdmin>>;
  let tenantA: string;
  let tenantB: string;
  let adminA: Awaited<ReturnType<typeof createUser>>;
  let adminB: Awaited<ReturnType<typeof createUser>>;
  let dispatchA: Awaited<ReturnType<typeof createUser>>;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  beforeEach(async () => {
    await resetDb(prisma);
    root = await createSuperAdmin(prisma);
    tenantA = (await createTenant(prisma, root.id)).id;
    tenantB = (await createTenant(prisma, root.id)).id;
    adminA = await createUser(prisma, { tenantId: tenantA, role: 'ADMIN' });
    adminB = await createUser(prisma, { tenantId: tenantB, role: 'ADMIN' });
    dispatchA = await createUser(prisma, { tenantId: tenantA, role: 'DISPATCH' });
  });

  const http = () => request(app.getHttpServer());

  describe('tenant isolation', () => {
    it('an ADMIN sees and edits only their own tenant’s users', async () => {
      const auth = await bearer(app, adminA);
      const list = await http().get('/users').set('Authorization', auth).expect(200);
      expect(list.body.map((u: { id: string }) => u.id).sort()).toEqual([adminA.id, dispatchA.id].sort());

      await http().get(`/users/${adminB.id}`).set('Authorization', auth).expect(404);
      await http().patch(`/users/${adminB.id}`).set('Authorization', auth).send({ firstName: 'X' }).expect(404);
      await http().post(`/users/${adminB.id}/reset-password`).set('Authorization', auth).expect(404);
      await http().delete(`/users/${adminB.id}`).set('Authorization', auth).expect(404);
    });

    it('ignores a tenantId sent by an ADMIN and creates in their own tenant', async () => {
      const auth = await bearer(app, adminA);
      const res = await http()
        .post('/users')
        .set('Authorization', auth)
        .send({ role: 'DISPATCH', username: 'newbie', firstName: 'New', lastName: 'Bie', tenantId: tenantB })
        .expect(201);
      expect(res.body.user.tenantId).toBe(tenantA);
    });

    it('SUPER_ADMIN sees every tenant and must name the tenant when creating', async () => {
      const auth = await bearer(app, root);
      const list = await http().get('/users').set('Authorization', auth).expect(200);
      expect(list.body).toHaveLength(4);

      const body = { role: 'DISPATCH', username: 'platformmade', firstName: 'P', lastName: 'M' };
      await http().post('/users').set('Authorization', auth).send(body).expect(400);
      const res = await http().post('/users').set('Authorization', auth).send({ ...body, tenantId: tenantB }).expect(201);
      expect(res.body.user.tenantId).toBe(tenantB);
    });

    it('an ADMIN sees and edits only their own tenant row, and cannot (de)activate it', async () => {
      const auth = await bearer(app, adminA);
      const list = await http().get('/tenants').set('Authorization', auth).expect(200);
      expect(list.body.map((t: { id: string }) => t.id)).toEqual([tenantA]);

      await http().patch(`/tenants/${tenantA}`).set('Authorization', auth).send({ name: 'Renamed' }).expect(200);
      // White text must stay readable on the brand colour (DESIGN-SYSTEM § 2.4).
      await http().patch(`/tenants/${tenantA}`).set('Authorization', auth).send({ primaryColor: '#facc15' }).expect(400);
      await http().patch(`/tenants/${tenantA}`).set('Authorization', auth).send({ primaryColor: '#1d4ed8' }).expect(200);
      await http().patch(`/tenants/${tenantA}`).set('Authorization', auth).send({ timezone: 'Invalid/Zone' }).expect(400);
      await http().patch(`/tenants/${tenantA}`).set('Authorization', auth).send({ timezone: 'UTC' }).expect(200);
      await http().patch(`/tenants/${tenantA}`).set('Authorization', auth).send({ isActive: false }).expect(403);
      await http().patch(`/tenants/${tenantB}`).set('Authorization', auth).send({ name: 'Nope' }).expect(404);
      await http().post('/tenants').set('Authorization', auth).send({ slug: 'x', name: 'X' }).expect(403);
    });

    it('deactivating a tenant locks out its users immediately', async () => {
      const auth = await bearer(app, adminA);
      await http().patch(`/tenants/${tenantA}`).set('Authorization', await bearer(app, root)).send({ isActive: false }).expect(200);
      await http().get('/users').set('Authorization', auth).expect(401);
    });
  });

  describe('user administration', () => {
    it('creates users with a one-time temporary password that must be changed', async () => {
      const auth = await bearer(app, adminA);
      const res = await http()
        .post('/users')
        .set('Authorization', auth)
        .send({ role: 'SALES_AGENT', email: 'agent@example.test', firstName: 'Ana', lastName: 'Gent' })
        .expect(201);
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(res.body.temporaryPassword).toHaveLength(16);

      const login = await http().post('/auth/login').send({ login: 'agent@example.test', password: res.body.temporaryPassword }).expect(200);
      expect(login.body.mustChangePassword).toBe(true);
      expect(await prisma.auditLog.count({ where: { action: 'user.create', entityId: res.body.user.id } })).toBe(1);
    });

    it('rejects duplicate logins, null required fields and platform-role escalation', async () => {
      const auth = await bearer(app, adminA);
      await http().post('/users').set('Authorization', auth).send({ role: 'DISPATCH', username: dispatchA.username, firstName: 'A', lastName: 'B' }).expect(409);
      await http().patch(`/users/${dispatchA.id}`).set('Authorization', auth).send({ firstName: null }).expect(400);
      await http().post('/users').set('Authorization', auth).send({ role: 'SUPER_ADMIN', username: 'evil', firstName: 'E', lastName: 'V' }).expect(403);
      await http().patch(`/users/${dispatchA.id}`).set('Authorization', auth).send({ role: 'SUPER_ADMIN' }).expect(400);
      await http().patch(`/users/${adminA.id}`).set('Authorization', auth).send({ role: 'DISPATCH' }).expect(400);
    });

    it('a role change ends the user’s sessions and is audited', async () => {
      const dispatchAuth = await bearer(app, dispatchA);
      await http().patch(`/users/${dispatchA.id}`).set('Authorization', await bearer(app, adminA)).send({ role: 'BC_OFFICER' }).expect(200);

      await http().get('/users').set('Authorization', dispatchAuth).expect(401);
      const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'user.role', entityId: dispatchA.id } });
      expect(log.data).toEqual({ from: 'DISPATCH', to: 'BC_OFFICER' });
    });

    it('soft-deletes users', async () => {
      await http().delete(`/users/${dispatchA.id}`).set('Authorization', await bearer(app, adminA)).expect(204);
      const row = await prisma.user.findUniqueOrThrow({ where: { id: dispatchA.id } });
      expect(row.deletedAt).not.toBeNull();
      await http().post('/auth/login').send({ login: dispatchA.username, password: 'Correct-horse-9' }).expect(401);
    });

    it('roles with own-scope see only themselves and cannot create users', async () => {
      const auth = await bearer(app, dispatchA);
      const list = await http().get('/users').set('Authorization', auth).expect(200);
      expect(list.body.map((u: { id: string }) => u.id)).toEqual([dispatchA.id]);
      await http().get(`/users/${adminA.id}`).set('Authorization', auth).expect(404);
      await http().post('/users').set('Authorization', auth).send({ role: 'DISPATCH', username: 'x1x', firstName: 'A', lastName: 'B' }).expect(403);
    });
  });

  describe('role restrictions (Q0003-3)', () => {
    it('an ADMIN can switch a module off for a role in their tenant only', async () => {
      const adminAuth = await bearer(app, adminA);
      const dispatchAuth = await bearer(app, dispatchA);
      const dispatchB = await createUser(prisma, { tenantId: tenantB, role: 'DISPATCH' });
      const dispatchBAuth = await bearer(app, dispatchB);

      const set = (restricted: boolean) =>
        http().put('/role-restrictions').set('Authorization', adminAuth).send({ role: 'DISPATCH', module: 'USERS', restricted });

      await set(true).expect(200);
      await http().get('/users').set('Authorization', dispatchAuth).expect(403);
      await http().get('/users').set('Authorization', dispatchBAuth).expect(200);

      await set(false).expect(200);
      await http().get('/users').set('Authorization', dispatchAuth).expect(200);
      expect(await prisma.auditLog.count({ where: { entity: 'role_module_restrictions' } })).toBe(2);
    });

    it('cannot restrict ADMIN or SUPER_ADMIN, and other roles cannot manage restrictions', async () => {
      const adminAuth = await bearer(app, adminA);
      await http().put('/role-restrictions').set('Authorization', adminAuth).send({ role: 'ADMIN', module: 'USERS', restricted: true }).expect(400);
      await http().put('/role-restrictions').set('Authorization', adminAuth).send({ role: 'DISPATCH', module: 'NOPE', restricted: true }).expect(400);
      await http()
        .put('/role-restrictions')
        .set('Authorization', await bearer(app, dispatchA))
        .send({ role: 'VIEWER', module: 'USERS', restricted: true })
        .expect(403);
    });
  });

  describe('tenant logo (0006)', () => {
    const logo = (auth: string, tenantId: string, file: Buffer = PNG, name = 'logo.png') => http().put(`/tenants/${tenantId}/logo`).set('Authorization', auth).attach('file', file, name);

    it('an ADMIN replaces their own tenant’s logo; every user of the tenant can load it, no one else', async () => {
      const admin = await bearer(app, adminA);
      const dispatch = await bearer(app, dispatchA);
      await http().get(`/tenants/${tenantA}/logo`).set('Authorization', dispatch).expect(404);

      const first = (await logo(admin, tenantA).expect(200)).body.logoFileId;
      expect(first).toBeTruthy();
      const res = await http().get(`/tenants/${tenantA}/logo`).set('Authorization', dispatch).buffer(true).expect(200);
      expect(res.headers['content-type']).toBe('image/png');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      await http().get(`/tenants/${tenantA}/logo`).set('Authorization', await bearer(app, adminB)).expect(404);
      await http().get(`/tenants/${tenantA}/logo`).expect(401);
      await http().get(`/tenants/${tenantA}/logo`).set('Authorization', await bearer(app, root)).expect(200);

      // A new logo replaces the old one, which is soft deleted.
      const second = (await logo(admin, tenantA).expect(200)).body.logoFileId;
      expect(second).not.toBe(first);
      expect((await prisma.file.findUniqueOrThrow({ where: { id: first } })).deletedAt).not.toBeNull();

      await http().delete(`/tenants/${tenantA}/logo`).set('Authorization', admin).expect(204);
      expect((await prisma.tenant.findUniqueOrThrow({ where: { id: tenantA } })).logoFileId).toBeNull();
      expect((await prisma.file.findUniqueOrThrow({ where: { id: second } })).deletedAt).not.toBeNull();
      await http().get(`/tenants/${tenantA}/logo`).set('Authorization', dispatch).expect(404);
    });

    it('takes only PNG or JPEG, from those who may edit the tenant', async () => {
      const admin = await bearer(app, adminA);
      expect((await logo(admin, tenantA, PDF, 'logo.pdf').expect(400)).body.message).toBe('Only PNG or JPEG images are accepted');
      await logo(admin, tenantA, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'logo.svg').expect(400);
      await logo(admin, tenantB).expect(404);
      await logo(await bearer(app, dispatchA), tenantA).expect(403);
      await logo(await bearer(app, root), tenantB).expect(200);
      expect(await prisma.file.count({ where: { ownerType: 'TENANT', tenantId: tenantA } })).toBe(0);
    });
  });
});
