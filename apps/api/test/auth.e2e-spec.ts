import { Controller, Get, type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service.js';
import { Roles } from '../src/auth/decorators.js';
import { setAuthRateLimitMultiplier } from '../src/auth/rate-limit.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createApp, createSuperAdmin, createTenant, createUser, deferred, resetDb } from './helpers.js';

@Controller('test')
class ProbeController {
  @Roles('ADMIN')
  @Get('admin-only')
  adminOnly() {
    return { ok: true };
  }

  // Deliberately missing @Roles(): must be denied.
  @Get('unguarded')
  unguarded() {
    return { ok: true };
  }
}

const PASSWORD = 'Correct-horse-9';

describe('auth (0005)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantId: string;

  beforeAll(async () => {
    app = await createApp([ProbeController]);
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  beforeEach(async () => {
    await resetDb(prisma);
    const root = await createSuperAdmin(prisma);
    tenantId = (await createTenant(prisma, root.id)).id;
  });

  const http = () => request(app.getHttpServer());
  const login = (login: string, password = PASSWORD) => http().post('/auth/login').send({ login, password });
  const refreshCookie = (res: request.Response) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('nx_rt='))!;

  it('lets only the web origin read responses, and of the extra headers only Date (the phone clock, VeriFi A18)', async () => {
    const res = await http().get('/auth/me').set('Origin', 'http://localhost:3001').expect(401);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3001');
    expect(res.headers['access-control-expose-headers']).toBe('Date');
    // The configured origin is always sent, never the caller's, so a browser on any other origin is refused.
    const other = await http().get('/auth/me').set('Origin', 'http://evil.test').expect(401);
    expect(other.headers['access-control-allow-origin']).toBe('http://localhost:3001');
  });

  it('logs in by email or username, case-insensitive, and sets a locked-down refresh cookie', async () => {
    const user = await createUser(prisma, { tenantId, role: 'DISPATCH' });

    const byEmail = await login(user.email!.toUpperCase()).expect(200);
    expect(byEmail.body.accessToken).toBeTypeOf('string');
    const cookie = refreshCookie(byEmail);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/auth/);

    await login(user.username!.toUpperCase()).expect(200);
  });

  it('gives the same error for unknown users, wrong passwords and inactive users', async () => {
    const user = await createUser(prisma, { tenantId, role: 'DISPATCH' });
    const inactive = await createUser(prisma, { tenantId, role: 'DISPATCH' });
    await prisma.user.update({ where: { id: inactive.id }, data: { isActive: false } });

    const a = await login('nobody@example.test').expect(401);
    const b = await login(user.email!, 'Wrong-password-1').expect(401);
    const c = await login(inactive.email!).expect(401);
    expect(a.body.message).toBe(b.body.message);
    expect(b.body.message).toBe(c.body.message);
  });

  it('accepts imported $2y$ bcrypt hashes', async () => {
    const legacy = bcrypt.hashSync(PASSWORD, 4).replace(/^\$2[ab]\$/, '$2y$');
    const user = await createUser(prisma, { tenantId, role: 'DISPATCH', passwordHash: legacy });
    await login(user.username!).expect(200);
  });

  it('locks the account after 10 failures', async () => {
    const user = await createUser(prisma, { tenantId, role: 'DISPATCH' });
    const auth = app.get(AuthService);
    for (let i = 0; i < 10; i++) await expect(auth.login(user.username!, 'Wrong-password-1', {})).rejects.toThrow();

    await expect(auth.login(user.username!, PASSWORD, {})).rejects.toThrow();
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  });

  it('rate-limits login attempts per IP and login', async () => {
    const user = await createUser(prisma, { tenantId, role: 'DISPATCH' });
    for (let i = 0; i < 5; i++) await login(user.username!, 'Wrong-password-1').expect(401);
    await login(user.username!, 'Wrong-password-1').expect(429);
  });

  it('multiplies the login limit when AUTH_RATE_LIMIT_MULTIPLIER is set', async () => {
    const user = await createUser(prisma, { tenantId, role: 'DISPATCH' });
    const app2 = await createApp([], { authRateLimitMultiplier: 2 });
    try {
      const attempt = () => request(app2.getHttpServer()).post('/auth/login').send({ login: user.username, password: 'Wrong-password-1' });
      for (let i = 0; i < 10; i++) await attempt().expect(401);
      await attempt().expect(429);
    } finally {
      setAuthRateLimitMultiplier(1);
      await app2.close();
    }
  });

  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const user = await createUser(prisma, { tenantId, role: 'DISPATCH' });
    const first = refreshCookie(await login(user.username!).expect(200));

    const rotated = await http().post('/auth/refresh').set('Cookie', first).expect(200);
    const second = refreshCookie(rotated);
    expect(second).not.toBe(first);

    // Replaying the first token is a theft signal: it fails and kills the second one too.
    await http().post('/auth/refresh').set('Cookie', first).expect(401);
    await http().post('/auth/refresh').set('Cookie', second).expect(401);
  });

  it('logout revokes the refresh token', async () => {
    const user = await createUser(prisma, { tenantId, role: 'DISPATCH' });
    const cookie = refreshCookie(await login(user.username!).expect(200));
    await http().post('/auth/logout').set('Cookie', cookie).expect(204);
    await http().post('/auth/refresh').set('Cookie', cookie).expect(401);
  });

  it.each([
    { action: 'token reuse', route: '/auth/refresh', status: 401, edit: null },
    { action: 'logout', route: '/auth/logout', status: 204, edit: null },
    { action: 'administrative role change', route: null, status: 200, edit: { role: 'VIEWER' } },
    { action: 'administrative deactivation', route: null, status: 200, edit: { isActive: false } },
  ])('leaves no active tokens when $action overlaps rotation', async ({ route, status, edit }) => {
    const user = await createUser(prisma, { tenantId, role: 'DISPATCH' });
    const first = refreshCookie(await login(user.username!).expect(200));
    const admin = edit ? await createUser(prisma, { tenantId, role: 'ADMIN' }) : null;
    const bearer = admin ? `Bearer ${(await login(admin.username!).expect(200)).body.accessToken}` : '';
    const jwt = app.get(JwtService);
    const sign = jwt.signAsync.bind(jwt);
    const signing = deferred<void>();
    const publish = deferred<void>();
    const pause = vi.spyOn(jwt, 'signAsync').mockImplementationOnce(async (...args) => {
      signing.resolve();
      await publish.promise;
      return sign(...args);
    });

    const rotation = http().post('/auth/refresh').set('Cookie', first).then((response) => response);
    let revocation: Promise<request.Response> | undefined;
    try {
      await Promise.race([
        signing.promise,
        rotation.then(() => { throw new Error('Rotation finished before reaching the publication gate'); }),
      ]);
      let finished = false;
      const revoke = route
        ? http().post(route).set('Cookie', first)
        : http().patch(`/users/${user.id}`).set('Authorization', bearer).send(edit ?? undefined);
      revocation = revoke.then((response) => {
        finished = true;
        return response;
      });
      // Wait for the overlap to reach the database or finish. Release rotation only
      // after either event so the test exercises both the old and serialized paths.
      const deadline = Date.now() + 3_000;
      while (!finished) {
        const [{ blocked }] = await prisma.$queryRaw<{ blocked: boolean }[]>`
          SELECT EXISTS (
            SELECT 1 FROM pg_stat_activity AS waiter
            JOIN pg_stat_activity AS writer ON writer.pid = ANY(pg_blocking_pids(waiter.pid))
            WHERE waiter.datname = current_database()
              AND writer.state = 'idle in transaction'
              AND writer.query LIKE '%"refresh_tokens"%'
          ) AS blocked`;
        if (blocked) break;
        if (Date.now() >= deadline) throw new Error('Concurrent revocation did not finish or wait on rotation');
      }
    } finally {
      publish.resolve();
      await Promise.allSettled([rotation, revocation]);
      pause.mockRestore();
    }

    const rotated = await rotation;
    expect(rotated.status).toBe(200);
    expect((await revocation)?.status).toBe(status);
    const rows = await prisma.refreshToken.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.familyId)).size).toBe(1);
    expect(rows.filter((row) => row.revokedAt === null)).toHaveLength(0);
    if (edit) {
      const saved = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(saved).toMatchObject({ ...edit, tokenVersion: user.tokenVersion + 1 });
      expect(await prisma.auditLog.findMany({ where: { entityId: user.id } })).toEqual([
        expect.objectContaining({ action: edit.role ? 'user.role' : 'user.deactivate', createdById: admin!.id }),
      ]);
      if (edit.isActive === false) {
        await http().patch(`/users/${user.id}`).set('Authorization', bearer).send({ isActive: true }).expect(200);
      }
      await http().get('/auth/me').set('Authorization', `Bearer ${rotated.body.accessToken}`).expect(401);
    }
    await http().post('/auth/refresh').set('Cookie', refreshCookie(rotated)).expect(401);
    await http().post('/auth/refresh').set('Cookie', first).expect(401);
  });

  it.each([
    { scenario: 'role changes', initialActive: true, firstEdit: { role: 'VIEWER' }, secondEdit: { role: 'DISPATCH' }, versionBumps: 2,
      actions: ['user.role', 'user.role'], data: [{ from: 'DISPATCH', to: 'VIEWER' }, { from: 'VIEWER', to: 'DISPATCH' }] },
    { scenario: 'activation followed by deactivation', initialActive: false, firstEdit: { isActive: true }, secondEdit: { isActive: false }, versionBumps: 1,
      actions: ['user.activate', 'user.deactivate'], data: [null, null] },
    { scenario: 'deactivation followed by reactivation', initialActive: true, firstEdit: { isActive: false }, secondEdit: { isActive: true }, versionBumps: 1,
      actions: ['user.deactivate', 'user.activate'], data: [null, null] },
  ])('uses committed account state for competing $scenario', async ({ initialActive, firstEdit, secondEdit, versionBumps, actions, data }) => {
    const target = await createUser(prisma, { tenantId, role: 'DISPATCH' });
    const session = await login(target.username!).expect(200);
    const cookie = refreshCookie(session);
    if (!initialActive) {
      await prisma.user.update({ where: { id: target.id }, data: { isActive: false } });
    }
    const admins = await Promise.all([createUser(prisma, { tenantId, role: 'ADMIN' }), createUser(prisma, { tenantId, role: 'ADMIN' })]);
    const tokens = await Promise.all(admins.map(async (admin) => `Bearer ${(await login(admin.username!).expect(200)).body.accessToken}`));
    const edit = (admin: number, fields: object) =>
      http().patch(`/users/${target.id}`).set('Authorization', tokens[admin]!).send(fields);
    const requests: Promise<request.Response>[] = [];
    try {
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${target.id}::uuid FOR NO KEY UPDATE`;
        for (const [admin, fields] of [firstEdit, secondEdit].entries()) {
          requests.push(edit(admin, fields).then((response) => response));
          const deadline = Date.now() + 3_000;
          while (true) {
            const [{ waiting }] = await tx.$queryRaw<{ waiting: number }[]>`
              SELECT count(*)::int AS waiting FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%users%'
                AND cardinality(pg_blocking_pids(pid)) > 0`;
            if (waiting === admin + 1) break;
            if (Date.now() >= deadline) throw new Error('Account edit did not queue on the target lock');
            await tx.$executeRaw`SELECT pg_stat_clear_snapshot()`;
          }
        }
      });
    } finally {
      await Promise.allSettled(requests);
    }

    expect((await Promise.all(requests)).map(({ status }) => status)).toEqual([200, 200]);
    const saved = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(saved).toMatchObject({ role: 'DISPATCH', isActive: initialActive, tokenVersion: target.tokenVersion + versionBumps });
    const audits = await prisma.auditLog.findMany({ where: { entityId: target.id }, orderBy: { id: 'asc' } });
    expect(audits.map(({ action, createdById, data }) => ({ action, createdById, data }))).toEqual(admins.map((admin, i) => ({
      action: actions[i], createdById: admin.id, data: data[i],
    })));
    const refresh = await prisma.refreshToken.findMany({ where: { userId: target.id } });
    expect(refresh).toHaveLength(1);
    expect(refresh[0]?.revokedAt).toBeInstanceOf(Date);

    if (!initialActive) await edit(0, { isActive: true }).expect(200);
    await http().post('/auth/refresh').set('Cookie', cookie).expect(401);
    await http().get('/auth/me').set('Authorization', `Bearer ${session.body.accessToken}`).expect(401);
  });

  it('keeps sessions on profile edits and refuses account writes by an unauthorized user', async () => {
    const admin = await createUser(prisma, { tenantId, role: 'ADMIN' });
    const target = await createUser(prisma, { tenantId, role: 'DISPATCH' });
    const original = await login(target.username!).expect(200);
    const adminSession = await login(admin.username!).expect(200);
    const update = (token: string, fields: object) =>
      http().patch(`/users/${target.id}`).set('Authorization', `Bearer ${token}`).send(fields);

    await update(original.body.accessToken, { role: 'ADMIN' }).expect(403);
    const adminPath = `/users/${admin.id.toUpperCase()}`;
    const adminBearer = `Bearer ${adminSession.body.accessToken}`;
    await http().patch(adminPath).set('Authorization', adminBearer).send({ isActive: false }).expect(400);
    await http().patch(adminPath).set('Authorization', adminBearer).send({ role: 'VIEWER' }).expect(400);
    await http().delete(adminPath).set('Authorization', adminBearer).expect(400);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).toMatchObject({
      role: 'ADMIN', isActive: true, deletedAt: null, tokenVersion: admin.tokenVersion,
    });
    await update(adminSession.body.accessToken, { firstName: 'Updated Profile' }).expect(200);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).toMatchObject({
      firstName: 'Updated Profile', role: 'DISPATCH', isActive: true, tokenVersion: target.tokenVersion,
    });
    expect(await prisma.auditLog.count({ where: { entityId: target.id } })).toBe(0);
    expect(await prisma.refreshToken.findMany({ where: { userId: target.id } })).toEqual([
      expect.objectContaining({ revokedAt: null }),
    ]);
    await http().get('/auth/me').set('Authorization', `Bearer ${original.body.accessToken}`).expect(200);
    await http().post('/auth/refresh').set('Cookie', refreshCookie(original)).expect(200);
  });

  it('forces a password change before anything else, and enforces the policy', async () => {
    const user = await createUser(prisma, { tenantId, role: 'ADMIN', mustChangePassword: true });
    const { accessToken } = (await login(user.username!).expect(200)).body;
    const bearer = `Bearer ${accessToken}`;

    await http().get('/auth/me').set('Authorization', bearer).expect(200);
    const blocked = await http().get('/test/admin-only').set('Authorization', bearer).expect(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const change = (newPassword: string) =>
      http().post('/auth/change-password').set('Authorization', bearer).send({ currentPassword: PASSWORD, newPassword });
    await change('short').expect(400);
    await change(`${user.username}-Long-enough-1`).expect(400);

    const changed = await change('A-much-better-passphrase').expect(200);
    expect(changed.body.mustChangePassword).toBe(false);

    // The old access token died with the token_version bump; the new one works.
    await http().get('/test/admin-only').set('Authorization', bearer).expect(401);
    await http().get('/test/admin-only').set('Authorization', `Bearer ${changed.body.accessToken}`).expect(200);
  });

  it('enforces @Roles() and denies handlers without it', async () => {
    const admin = await createUser(prisma, { tenantId, role: 'ADMIN' });
    const dispatch = await createUser(prisma, { tenantId, role: 'DISPATCH' });
    const adminToken = `Bearer ${(await login(admin.username!).expect(200)).body.accessToken}`;
    const dispatchToken = `Bearer ${(await login(dispatch.username!).expect(200)).body.accessToken}`;

    await http().get('/test/admin-only').expect(401);
    await http().get('/test/admin-only').set('Authorization', 'Bearer garbage').expect(401);
    await http().get('/test/admin-only').set('Authorization', adminToken).expect(200);
    await http().get('/test/admin-only').set('Authorization', dispatchToken).expect(403);
    await http().get('/test/unguarded').set('Authorization', adminToken).expect(403);
  });

  it('rejects existing access tokens as soon as a user is deactivated', async () => {
    const admin = await createUser(prisma, { tenantId, role: 'ADMIN' });
    const token = `Bearer ${(await login(admin.username!).expect(200)).body.accessToken}`;
    await prisma.user.update({ where: { id: admin.id }, data: { isActive: false } });
    await http().get('/test/admin-only').set('Authorization', token).expect(401);
  });
});
