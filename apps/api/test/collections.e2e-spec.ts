import type { INestApplication } from '@nestjs/common';
import { StorageDisk } from '@nestjs/storage';
import { randomUUIDv7 } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import { setTimeout as delay } from 'node:timers/promises';
import request from 'supertest';
import { vi } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
const DAY = '2026-11-20';
// 10:00 in Manila (UTC+8), the tenant default timezone.
const AT = '2026-11-20T02:00:00Z';
const IBAS_CSV = 'AcctNo,Receipt No,Cash,Subscriber Name\n1001,OR-9,"1,000.00",Cruz\n1002,OR-10,100.50,Reyes\n';
const DAY_URL = `/collection-days/${DAY}`;

describe('collections (Phase 6)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let disk: StorageDisk;
  let rootAuth: string;
  let tenantA: string;
  let tenantB: string;
  let admin: string;
  let adminId: string;
  let bc: { id: string; auth: string };
  let viewer: string;
  let support: string;
  let adminB: string;
  let customer: string;
  let opt: Record<'cash' | 'check' | 'bank' | 'ibas', string>;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    disk = app.get(StorageDisk);
  });
  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());
  const post = (auth: string, url: string, body: object = {}) => http().post(url).set('Authorization', auth).send(body);
  const get = (auth: string, url: string) => http().get(url).set('Authorization', auth);
  const option = async (body: object) => (await post(admin, '/log-options', body).expect(201)).body.id as string;
  const pay = (auth: string, body: object = {}) =>
    post(auth, '/payments', { customerId: customer, collectedAt: AT, orNumber: `OR-${Math.random()}`, amount: '1120.00', paymentTypeId: opt.cash, ...body });
  const importCsv = (auth: string, csv: string, collectedOn = DAY, name = 'trail.csv') =>
    http().post('/ibas-imports').set('Authorization', auth).field('collectedOn', collectedOn).attach('file', Buffer.from(csv), name);
  const day = async (auth = admin) => (await get(auth, `/collection-days/${DAY}`).expect(200)).body;
  const saveDay = (notes = 'checked') => http().put(DAY_URL).set('Authorization', bc.auth).send({ manualTotal: '0', notes });
  const attach = (name = 'slip.png') => http().post(`${DAY_URL}/files`).set('Authorization', bc.auth).attach('file', PNG, name);
  const remove = (id: string) => http().delete(`${DAY_URL}/files/${id}`).set('Authorization', bc.auth);

  async function filesSnapshot() {
    const metadata = await prisma.file.findMany({ where: { tenantId: tenantA }, orderBy: { id: 'asc' } });
    const { entries, cursor } = await disk.list({ prefix: `${tenantA}/` });
    expect(cursor).toBeUndefined();
    const objects = await Promise.all(entries.map(async ({ key }) => [key, await buffer((await disk.get(key)).body)]));
    return { metadata, objects };
  }

  async function importsSnapshot() {
    return {
      imports: await prisma.ibasImport.findMany({ where: { tenantId: tenantA }, orderBy: { id: 'asc' } }),
      rows: await prisma.ibasAuditRow.findMany({ where: { tenantId: tenantA }, orderBy: { id: 'asc' } }),
      files: await filesSnapshot(),
      day: await day(),
    };
  }

  function pauseNextPut() {
    let markEntered!: () => void;
    let resume!: () => void;
    const entered = new Promise<void>((resolve) => { markEntered = resolve; });
    const resumed = new Promise<void>((resolve) => { resume = resolve; });
    const put = disk.put.bind(disk);
    const spy = vi.spyOn(disk, 'put').mockImplementationOnce(async (...args) => {
      markEntered();
      await resumed;
      return put(...args);
    });
    return { entered, resume, restore: () => spy.mockRestore() };
  }

  async function pausedWriterPid() {
    const writers = await prisma.$queryRaw<{ pid: number }[]>`
      SELECT pid FROM pg_stat_activity
      WHERE datname = current_database() AND state = 'idle in transaction'
        AND query LIKE '%daily_collection_summaries%'`;
    expect(writers).toHaveLength(1);
    return writers[0].pid;
  }

  async function waitForBlockedQuery(blocker: number, statement: string, requestFinished: () => boolean) {
    const deadline = Date.now() + 3_000;
    while (!requestFinished() && Date.now() < deadline) {
      const [{ blocked }] = await prisma.$queryRaw<{ blocked: boolean }[]>`
        SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND pid <> pg_backend_pid()
            AND query LIKE ${statement} AND ${blocker}::int = ANY(pg_blocking_pids(pid))
        ) AS blocked`;
      if (blocked) return;
      await delay(20);
    }
    throw new Error('Expected the concurrent request to wait on the day lock');
  }

  beforeEach(async () => {
    await resetDb(prisma);
    const root = await createSuperAdmin(prisma);
    rootAuth = await bearer(app, root);
    tenantA = (await createTenant(prisma, root.id)).id;
    tenantB = (await createTenant(prisma, root.id)).id;
    const adminUser = await createUser(prisma, { tenantId: tenantA, role: 'ADMIN' });
    admin = await bearer(app, adminUser);
    adminId = adminUser.id;
    const bcUser = await createUser(prisma, { tenantId: tenantA, role: 'BC_OFFICER' });
    bc = { id: bcUser.id, auth: await bearer(app, bcUser) };
    support = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_SUPPORT' }));
    viewer = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'VIEWER' }));
    adminB = await bearer(app, await createUser(prisma, { tenantId: tenantB, role: 'ADMIN' }));
    customer = (await post(admin, '/customers', { firstName: 'Pay', lastName: 'Er', status: 'ACTIVE' }).expect(201)).body.id;
    opt = {
      cash: await option({ kind: 'PAYMENT_TYPE', name: 'Cash' }),
      check: await option({ kind: 'PAYMENT_TYPE', name: 'Check', requiresBank: true }),
      bank: await option({ kind: 'BANK', name: 'BDO' }),
      ibas: await option({ kind: 'IBAS_CODE', name: '191' }),
    };
  });

  describe('payments', () => {
    it('uses Collections permissions for payment options and scopes platform reads to the selected tenant', async () => {
      await option({ kind: 'CHANNEL', name: 'Phone' });
      await http().put('/role-restrictions').set('Authorization', admin)
        .send({ role: 'BC_OFFICER', module: 'BUSINESS_CENTER', restricted: true }).expect(200);
      await get(bc.auth, '/log-options').expect(403);
      const options = (await get(bc.auth, `/payments/options?tenantId=${tenantB}`).expect(200)).body;
      expect(options).toHaveLength(4);
      expect(options).toContainEqual({ id: opt.check, kind: 'PAYMENT_TYPE', name: 'Check', requiresBank: true });
      await get(support, '/payments/options').expect(403);
      await get(rootAuth, '/payments/options').expect(400);
      expect((await get(rootAuth, `/payments/options?tenantId=${tenantB}`).expect(200)).body).toEqual([]);

      await pay(bc.auth).expect(201);
      expect((await get(rootAuth, `/payments?tenantId=${tenantA}`).expect(200)).body).toHaveLength(1);
      expect((await get(rootAuth, `/payments?tenantId=${tenantB}`).expect(200)).body).toEqual([]);
      expect((await get(adminB, `/payments?tenantId=${tenantA}`).expect(200)).body).toEqual([]);
      expect((await get(rootAuth, `/customers?tenantId=${tenantA}`).expect(200)).body).toHaveLength(1);
      expect((await get(rootAuth, `/customers?tenantId=${tenantB}`).expect(200)).body).toEqual([]);
      expect((await get(adminB, `/customers?tenantId=${tenantA}`).expect(200)).body).toEqual([]);
    });

    it('take the collector from the session, compute the net, and validate type, bank, EWT and OR number', async () => {
      // The collector is never taken from the body (CRM D9).
      await pay(bc.auth, { collectorId: bc.id }).expect(400);
      const p = (await pay(bc.auth, { orNumber: 'OR-1', ewtRate: 2, ibasCodeId: opt.ibas }).expect(201)).body;
      expect(p.collectorId).toBe(bc.id);
      expect(Number(p.netAmount)).toBe(1100);

      await pay(bc.auth, { orNumber: 'or-1' }).expect(409);
      await pay(bc.auth, { paymentTypeId: opt.check }).expect(400);
      await pay(bc.auth, { paymentTypeId: opt.check, bankId: opt.bank }).expect(201);
      await pay(bc.auth, { paymentTypeId: opt.bank }).expect(400);
      await pay(bc.auth, { ewtRate: 5 }).expect(400);
      await pay(bc.auth, { amount: '0.00' }).expect(400);
      await pay(bc.auth, { amount: '12.345' }).expect(400);
      await pay(support).expect(403);
      await pay(adminB).expect(400);
      expect((await get(adminB, '/payments').expect(200)).body).toEqual([]);
    });

    it('edits keep the collector; only admins delete (soft), which frees the OR number', async () => {
      const id = (await pay(bc.auth, { orNumber: 'OR-2' }).expect(201)).body.id;
      const edited = (await http().patch(`/payments/${id}`).set('Authorization', admin).send({ amount: '560.00', ewtRate: 7 }).expect(200)).body;
      expect(edited.collectorId).toBe(bc.id);
      expect(Number(edited.netAmount)).toBe(525);

      await http().delete(`/payments/${id}`).set('Authorization', bc.auth).expect(403);
      await http().delete(`/payments/${id}`).set('Authorization', admin).expect(204);
      expect(await prisma.payment.count({ where: { id, deletedAt: { not: null } } })).toBe(1);
      await pay(bc.auth, { orNumber: 'OR-2' }).expect(201);
    });
  });

  describe('IBAS import', () => {
    it('is CSV only, all or nothing, and a re-import adds nothing', async () => {
      const first = (await importCsv(bc.auth, IBAS_CSV).expect(201)).body;
      expect(first).toMatchObject({ rowCount: 2, skippedCount: 0 });
      const again = (await importCsv(bc.auth, IBAS_CSV).expect(201)).body;
      expect(again).toMatchObject({ rowCount: 0, skippedCount: 2 });

      await importCsv(bc.auth, 'Cash\n10\nabc\n').expect(400);
      await importCsv(bc.auth, 'AcctNo\n1\n').expect(400);
      await http().post('/ibas-imports').set('Authorization', bc.auth).field('collectedOn', DAY).attach('file', PNG, 'a.png').expect(400);
      expect(await prisma.ibasAuditRow.count()).toBe(2);

      const rows = (await get(bc.auth, `/ibas-rows?collectedOn=${DAY}`).expect(200)).body;
      expect(rows.map((r: { receiptNumber: string }) => r.receiptNumber).sort()).toEqual(['OR-10', 'OR-9']);
      expect((await get(adminB, `/ibas-rows?collectedOn=${DAY}`).expect(200)).body).toEqual([]);
      expect((await get(rootAuth, `/ibas-rows?collectedOn=${DAY}&tenantId=${tenantB}`).expect(200)).body).toEqual([]);
      expect((await get(rootAuth, `/ibas-rows?collectedOn=${DAY}&tenantId=${tenantA}`).expect(200)).body).toHaveLength(2);
      const file = await get(bc.auth, `/ibas-imports/${first.id}/file`).expect(200);
      expect(file.headers['content-type']).toMatch(/text\/csv/);
      expect(file.headers['content-disposition']).toBe("attachment; filename*=UTF-8''trail.csv");
      expect(file.headers['x-content-type-options']).toBe('nosniff');
      expect(file.headers['cache-control']).toBe('private, no-store');
      expect(file.text).toBe(IBAS_CSV);
      const metadata = await prisma.file.findUniqueOrThrow({ where: { id: first.fileId } });
      expect(metadata).toMatchObject({ tenantId: tenantA, ownerType: 'IBAS_IMPORT', ownerId: first.id, storageKey: `${tenantA}/${first.fileId}` });
      expect(again.fileId).not.toBe(first.fileId);
      expect((await get(bc.auth, `/ibas-imports/${again.id}/file`).expect(200)).text).toBe(IBAS_CSV);
      await get(adminB, `/ibas-imports/${first.id}/file`).expect(404);
    });

    it('refuses an approved-day import without changing rows, files or bytes', async () => {
      await importCsv(bc.auth, IBAS_CSV).expect(201);
      await saveDay().expect(200);
      await post(bc.auth, `${DAY_URL}/verify`).expect(200);
      await post(admin, `${DAY_URL}/approve`).expect(200);
      const before = await importsSnapshot();
      const put = vi.spyOn(disk, 'put');
      try {
        await importCsv(bc.auth, IBAS_CSV.replace('OR-9', 'OR-11')).expect(409);
        expect(await importsSnapshot()).toEqual(before);
        expect(put).not.toHaveBeenCalled();
      } finally {
        put.mockRestore();
      }
    });

    it('rolls back an IBAS import after its source and rows were written', async () => {
      await importCsv(bc.auth, IBAS_CSV).expect(201);
      await saveDay().expect(200);
      await post(bc.auth, `${DAY_URL}/verify`).expect(200);
      const before = await importsSnapshot();
      const transact = prisma.$transaction.bind(prisma);
      const transaction = vi.spyOn(prisma, '$transaction').mockImplementationOnce((operation, options) =>
        transact(async (tx) => {
          await operation(tx);
          throw new Error('Test failure before IBAS commit');
        }, options),
      );
      try {
        await importCsv(bc.auth, IBAS_CSV.replace('OR-9', 'OR-11')).expect(500);
        expect(await importsSnapshot()).toEqual(before);
      } finally {
        transaction.mockRestore();
      }
    });

    it('serializes the first IBAS import with creation of the day summary', async () => {
      const pause = pauseNextPut();
      const importing = importCsv(bc.auth, IBAS_CSV).then((response) => response);
      let saving: typeof importing | undefined;
      let saved = false;
      try {
        await Promise.race([pause.entered, importing.then(() => { throw new Error('Import ended before storage'); })]);
        const blocker = await pausedWriterPid();
        saving = saveDay().then((response) => {
          saved = true;
          return response;
        });
        await waitForBlockedQuery(blocker, '%pg_advisory_xact_lock%', () => saved);
      } finally {
        pause.resume();
        await Promise.allSettled([importing, saving]);
        pause.restore();
      }
      expect((await importing).status).toBe(201);
      expect((await saving!).status).toBe(200);
      await post(bc.auth, `${DAY_URL}/verify`).expect(200);
      await post(admin, `${DAY_URL}/approve`).expect(200);
      expect(Number((await day()).ibasTotal)).toBe(1100.5);
    }, 12_000);
  });

  describe('daily reconciliation', () => {
    it('shows the three totals', async () => {
      await pay(bc.auth, { ewtRate: 2 }).expect(201);
      await pay(bc.auth, { collectedAt: '2026-11-20T17:00:00Z' }).expect(201); // 01:00 on the 21st in Manila
      await importCsv(bc.auth, IBAS_CSV).expect(201);
      await http().put(`/collection-days/${DAY}`).set('Authorization', bc.auth).send({ manualTotal: '1100.00', notes: 'ok' }).expect(200);
      const d = await day();
      expect([Number(d.systemTotal), Number(d.ibasTotal)]).toEqual([1100, 1100.5]);
      expect(d).toMatchObject({ matchesSystem: true, matchesIbas: false, summary: { notes: 'ok' } });
    });

    it('verify then approve by someone else; approved days are locked until an admin reopens them', async () => {
      await post(bc.auth, `/collection-days/${DAY}/verify`).expect(404);
      await http().put(`/collection-days/${DAY}`).set('Authorization', bc.auth).send({ manualTotal: '0' }).expect(200);
      await post(admin, `/collection-days/${DAY}/approve`).expect(409);
      await post(bc.auth, `/collection-days/${DAY}/verify`).expect(200);
      await post(bc.auth, `/collection-days/${DAY}/verify`).expect(409);
      await post(bc.auth, `/collection-days/${DAY}/approve`).expect(403);
      await post(support, `/collection-days/${DAY}/approve`).expect(403);
      expect((await post(admin, `/collection-days/${DAY}/approve`).expect(200)).body.summary.approvedAt).toBeTruthy();

      await pay(bc.auth).expect(409);
      await importCsv(bc.auth, IBAS_CSV).expect(409);
      await http().put(`/collection-days/${DAY}`).set('Authorization', bc.auth).send({ notes: 'late' }).expect(409);
      await http().post(`/collection-days/${DAY}/files`).set('Authorization', bc.auth).attach('file', PNG, 'slip.png').expect(409);

      await post(bc.auth, `/collection-days/${DAY}/reopen`).expect(403);
      const reopened = (await post(admin, `/collection-days/${DAY}/reopen`).expect(200)).body.summary;
      expect(reopened).toMatchObject({ verifiedAt: null, approvedAt: null });
      expect(await prisma.auditLog.count({ where: { action: 'collections.reopen' } })).toBe(1);
      await pay(bc.auth).expect(201);
    });

    it('a change to a verified day clears the verification', async () => {
      await http().put(`/collection-days/${DAY}`).set('Authorization', bc.auth).send({ manualTotal: '0' }).expect(200);
      await post(bc.auth, `/collection-days/${DAY}/verify`).expect(200);
      const payment = (await pay(admin).expect(201)).body;
      expect((await day()).summary.verifiedAt).toBeNull();

      await post(bc.auth, `/collection-days/${DAY}/verify`).expect(200);
      await http().patch(`/payments/${payment.id}`).set('Authorization', admin).send({ amount: '100.00' }).expect(200);
      expect((await day()).summary.verifiedAt).toBeNull();

      await post(bc.auth, `/collection-days/${DAY}/verify`).expect(200);
      const file = (await http().post(`/collection-days/${DAY}/files`).set('Authorization', bc.auth).attach('file', PNG, 'slip.png').expect(201)).body;
      const d = await day();
      expect(d.summary.verifiedAt).toBeNull();
      expect(d.files.map((f: { id: string }) => f.id)).toEqual([file.id]);
      await get(bc.auth, `/collection-days/${DAY}/files/${file.id}`).expect(200);
      await get(adminB, `/collection-days/${DAY}/files/${file.id}`).expect(404);

      await post(bc.auth, `${DAY_URL}/verify`).expect(200);
      await remove(file.id).expect(204);
      expect(await day()).toMatchObject({ summary: { verifiedAt: null, verifiedById: null }, files: [] });
      await get(bc.auth, `${DAY_URL}/files/${file.id}`).expect(404);
      const removed = await prisma.file.findUniqueOrThrow({ where: { id: file.id } });
      expect(removed).toMatchObject({ deletedAt: expect.any(Date), updatedById: bc.id });
      expect(await buffer((await disk.get(removed.storageKey)).body)).toEqual(PNG);
      await post(bc.auth, `${DAY_URL}/verify`).expect(200);
    });

    it('preserves verified evidence when storage or removal fails', async () => {
      await saveDay().expect(200);
      await attach().expect(201);
      const other = (await http().post('/collection-days/2026-11-21/files').set('Authorization', bc.auth)
        .attach('file', PNG, 'other.png').expect(201)).body;
      await post(bc.auth, `${DAY_URL}/verify`).expect(200);
      const before = { day: await day(), files: await filesSnapshot() };
      const put = disk.put.bind(disk);
      const fault = vi.spyOn(disk, 'put').mockImplementationOnce(async (...args) => {
        await put(...args);
        throw new Error('Test storage failure after write');
      });
      try {
        await attach('failed.png').expect(500);
        expect({ day: await day(), files: await filesSnapshot() }).toEqual(before);
      } finally {
        fault.mockRestore();
      }
      for (const id of [randomUUIDv7(), other.id]) {
        await remove(id).expect(404);
        expect({ day: await day(), files: await filesSnapshot() }).toEqual(before);
      }
    });

    it('serializes an evidence upload with verification and approval', async () => {
      await saveDay().expect(200);
      const original = (await attach().expect(201)).body;
      const pause = pauseNextPut();
      const attaching = attach('second.png').then((response) => response);
      let verifying: typeof attaching | undefined;
      let verified = false;
      try {
        await Promise.race([pause.entered, attaching.then(() => { throw new Error('Attachment ended before storage'); })]);
        const blocker = await pausedWriterPid();
        verifying = post(bc.auth, `${DAY_URL}/verify`).then((response) => {
          verified = true;
          return response;
        });
        await waitForBlockedQuery(blocker, '%UPDATE%"daily_collection_summaries"%', () => verified);
      } finally {
        pause.resume();
        await Promise.allSettled([attaching, verifying]);
        pause.restore();
      }
      const upload = await attaching;
      const verification = await verifying!;
      expect(upload.status).toBe(201);
      expect(verification.status).toBe(200);
      const evidence = [original.id as string, upload.body.id as string].sort();
      expect(verification.body.files.map((f: { id: string }) => f.id).sort()).toEqual(evidence);
      const approval = (await post(admin, `${DAY_URL}/approve`).expect(200)).body;
      const approved = await day();
      expect(approved.files.map((f: { id: string }) => f.id).sort()).toEqual(evidence);
      expect(approved.summary).toEqual(approval.summary);
      expect(approved.summary).toMatchObject({ verifiedById: bc.id, approvedById: adminId, verifiedAt: expect.any(String), approvedAt: expect.any(String) });
      for (const id of evidence) {
        expect((await get(admin, `${DAY_URL}/files/${id}`).expect(200)).body).toEqual(PNG);
      }

      const before = await filesSnapshot();
      const put = vi.spyOn(disk, 'put');
      try {
        await attach('refused.png').expect(409);
        await remove(original.id).expect(409);
        expect(await filesSnapshot()).toEqual(before);
        expect(await day()).toEqual(approved);
        expect(put).not.toHaveBeenCalled();
      } finally {
        put.mockRestore();
      }
    }, 12_000);

    it('scopes private file reads by tenant and module and refuses viewer mutations', async () => {
      const batch = (await importCsv(bc.auth, IBAS_CSV).expect(201)).body;
      const evidence = (await attach().expect(201)).body;
      const sourceUrl = `/ibas-imports/${batch.id}/file`;
      const evidenceUrl = `${DAY_URL}/files/${evidence.id}`;
      await http().put(DAY_URL).set('Authorization', adminB).send({ manualTotal: '0' }).expect(200);

      expect((await get(viewer, sourceUrl).expect(200)).text).toBe(IBAS_CSV);
      expect((await get(viewer, evidenceUrl).expect(200)).body).toEqual(PNG);
      await http().get(sourceUrl).expect(401);
      await http().get(evidenceUrl).expect(401);
      await get(adminB, `${sourceUrl}?tenantId=${tenantA}`).expect(404);
      await get(adminB, `${evidenceUrl}?tenantId=${tenantA}`).expect(404);

      const before = await importsSnapshot();
      await pay(viewer).expect(403);
      await importCsv(viewer, IBAS_CSV).expect(403);
      await http().put(DAY_URL).set('Authorization', viewer).send({ notes: 'refused' }).expect(403);
      await http().post(`${DAY_URL}/files`).set('Authorization', viewer).attach('file', PNG, 'refused.png').expect(403);
      await http().delete(evidenceUrl).set('Authorization', viewer).expect(403);
      for (const action of ['verify', 'approve', 'reopen']) {
        await post(viewer, `${DAY_URL}/${action}`).expect(403);
      }
      expect(await importsSnapshot()).toEqual(before);
      expect(await prisma.payment.count({ where: { tenantId: tenantA } })).toBe(0);

      await http().put('/role-restrictions').set('Authorization', admin)
        .send({ role: 'VIEWER', module: 'COLLECTIONS', restricted: true }).expect(200);
      await get(viewer, sourceUrl).expect(403);
      await get(viewer, evidenceUrl).expect(403);
    });
  });
});
