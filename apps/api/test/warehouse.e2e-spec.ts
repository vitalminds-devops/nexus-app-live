import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { vi } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, deferred, resetDb, untilBlocked } from './helpers.js';

describe('warehouse (Phase 4, 0008)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let stock: string;
  let dispatcher: string;
  let viewer: string;
  let adminB: string;
  let main: string;
  let crewLoc: string;
  let modem: string;
  let cable: string;
  let connector: string;
  let crewId: string;
  let customer: string;
  let root: string;
  let tenantA: string;
  let tenantB: string;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());
  const post = (auth: string, url: string, body: object) => http().post(url).set('Authorization', auth).send(body);
  const get = async (auth: string, url: string) => (await http().get(url).set('Authorization', auth).expect(200)).body;
  const id = async (r: request.Test) => (await r.expect(201)).body.id as string;

  beforeEach(async () => {
    await resetDb(prisma);
    const rootUser = await createSuperAdmin(prisma);
    root = await bearer(app, rootUser);
    tenantA = (await createTenant(prisma, rootUser.id)).id;
    tenantB = (await createTenant(prisma, rootUser.id)).id;
    admin = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'ADMIN' }));
    stock = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'INVENTORY_STAFF' }));
    dispatcher = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'DISPATCH' }));
    viewer = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'VIEWER' }));
    adminB = await bearer(app, await createUser(prisma, { tenantId: tenantB, role: 'ADMIN' }));

    const unit = await id(post(stock, '/units', { name: 'pc' }));
    main = await id(post(stock, '/stock-locations', { name: 'Main', type: 'WAREHOUSE' }));
    crewLoc = await id(post(stock, '/stock-locations', { name: 'Crew 1 van', type: 'CREW' }));
    modem = await id(post(stock, '/materials', { code: 'ONU-1', description: 'ONU', unitId: unit, kind: 'SERIALIZED' }));
    cable = await id(post(stock, '/materials', { code: 'DROP-1', description: 'Drop cable', unitId: unit, kind: 'REEL' }));
    connector = await id(post(stock, '/materials', { code: 'FC-1', description: 'Fast connector', unitId: unit, kind: 'BULK' }));

    const tech = await createUser(prisma, { tenantId: tenantA, role: 'TECHNICIAN' });
    crewId = await id(post(dispatcher, '/crews', { name: 'Crew 1', leaderId: tech.id, memberIds: [tech.id], stockLocationId: crewLoc }));
    customer = await id(post(admin, '/customers', { firstName: 'Wa', lastName: 'Rehouse' }));
  });

  const balance = async (material: string, location: string) =>
    (await prisma.stockBalance.findUnique({ where: { materialId_locationId: { materialId: material, locationId: location } } }))?.quantity ?? 0;
  const serialId = async (serialNo: string) => (await prisma.serial.findFirstOrThrow({ where: { serialNo } })).id;
  const reelId = async () => (await prisma.reel.findFirstOrThrow()).id;

  async function stockMain() {
    await post(stock, '/deliveries', {
      locationId: main,
      deliveryDate: '2026-11-21',
      mrfNumber: 'MRF-1',
      items: [
        { materialId: modem, serials: [{ serialNo: 'SN-A', macAddress: 'AA:01' }, { serialNo: 'SN-B' }, { serialNo: 'SN-C' }] },
        { materialId: cable, reels: [{ reelNo: 'R-1' }] },
        { materialId: connector, quantity: 50 },
      ],
    }).expect(201);
  }
  async function stockCrew() {
    await stockMain();
    await post(stock, '/transfers', {
      fromLocationId: main,
      toLocationId: crewLoc,
      remarks: 'Issue to crew',
      items: [
        { materialId: modem, serialIds: [await serialId('SN-A'), await serialId('SN-B')] },
        { materialId: cable, reelIds: [await reelId()] },
        { materialId: connector, quantity: 40 },
      ],
    }).expect(201);
  }
  /** A REPAIR job order that the crew resolved, ready for materials. */
  async function resolvedJo(type = 'REPAIR') {
    const jo = await id(post(dispatcher, '/job-orders', { type, customerId: customer }));
    await post(dispatcher, `/job-orders/${jo}/transitions`, { to: 'DISPATCHED', crewId }).expect(200);
    return jo;
  }
  const resolve = async (jo: string) => {
    const attempt = await prisma.jobOrderDispatch.findFirstOrThrow({ where: { jobOrderId: jo, statusAtEnd: null } });
    return post(dispatcher, `/job-orders/${jo}/transitions`, {
      to: 'RESOLVED', accountNumber: 'ACC-1', completedAt: new Date(Date.now() + 60_000), expectedDispatchId: attempt.id,
    }).expect(200);
  };

  describe('deliveries', () => {
    it('receive serials, reels and bulk into a warehouse, all or nothing', async () => {
      await stockMain();
      expect([await balance(modem, main), await balance(cable, main), await balance(connector, main)]).toEqual([3, 2000, 50]);
      expect(await prisma.stockMovement.count()).toBe(5);

      const dup = { locationId: main, deliveryDate: '2026-11-21', items: [{ materialId: connector, quantity: 5 }, { materialId: modem, serials: [{ serialNo: 'sn-a' }] }] };
      await post(stock, '/deliveries', dup).expect(409);
      expect(await balance(connector, main)).toBe(50);

      await post(stock, '/deliveries', { ...dup, locationId: crewLoc }).expect(400);
      await post(stock, '/deliveries', { locationId: main, deliveryDate: '2026-11-21', items: [{ materialId: modem, quantity: 2 }] }).expect(400);
      await post(viewer, '/deliveries', dup).expect(403);
    });

    it('accept a 2,000-serial delivery with MACs (body over the 100 KB default)', async () => {
      const hex = (i: number) => i.toString(16).toUpperCase().padStart(4, '0');
      const serials = Array.from({ length: 2000 }, (_, i) => ({ serialNo: `HWTC5A3C${hex(i)}`, macAddress: `A4:7E:39:00:${hex(i).slice(0, 2)}:${hex(i).slice(2)}` }));
      await post(stock, '/deliveries', { locationId: main, deliveryDate: '2026-11-21', items: [{ materialId: modem, serials }] }).expect(201);
      expect(await balance(modem, main)).toBe(2000);
    }, 60_000);
  });

  describe('transfers', () => {
    it('move serials, reels and quantities, and never overdraw', async () => {
      await stockCrew();
      expect([await balance(modem, main), await balance(modem, crewLoc)]).toEqual([1, 2]);
      expect([await balance(cable, main), await balance(cable, crewLoc)]).toEqual([0, 2000]);
      expect([await balance(connector, main), await balance(connector, crewLoc)]).toEqual([10, 40]);
      expect((await prisma.serial.findFirstOrThrow({ where: { serialNo: 'SN-A' } })).locationId).toBe(crewLoc);

      const back = { fromLocationId: crewLoc, toLocationId: main, remarks: 'Return' };
      const res = await post(stock, '/transfers', { ...back, items: [{ materialId: connector, quantity: 41 }] }).expect(409);
      expect(res.body.message).toMatch(/Not enough stock/);
      await post(stock, '/transfers', { ...back, items: [{ materialId: modem, serialIds: [await serialId('SN-C')] }] }).expect(409);
      await post(stock, '/transfers', { ...back, toLocationId: crewLoc, items: [{ materialId: connector, quantity: 1 }] }).expect(400);
      await post(adminB, '/transfers', { ...back, items: [{ materialId: connector, quantity: 1 }] }).expect(404);
      expect(await prisma.transfer.count()).toBe(1);
    });

    it('serialize concurrent withdrawals on the balance row', async () => {
      await stockCrew();
      const body = { fromLocationId: crewLoc, toLocationId: main, remarks: 'Race', items: [{ materialId: connector, quantity: 30 }] };
      const results = await Promise.all([post(stock, '/transfers', body), post(stock, '/transfers', body)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await balance(connector, crewLoc)).toBe(10);
    });
  });

  describe('lock-order conflicts', () => {
    // Two documents that touch the same balance rows in opposite order: PostgreSQL aborts one as a deadlock victim.
    // That must read as a retryable 409, never a 500, and must leave no half-written document.
    it('answers 409 when a transfer is chosen as the deadlock victim', async () => {
      await stockMain();
      const unit = (await prisma.unit.findFirstOrThrow()).id;
      const other = await id(post(stock, '/materials', { code: 'FC-2', description: 'Second connector', unitId: unit, kind: 'BULK' }));
      await post(stock, '/deliveries', { locationId: main, deliveryDate: '2026-11-22', mrfNumber: 'MRF-2', items: [{ materialId: other, quantity: 10 }] }).expect(201);

      const held = deferred<void>();
      const release = deferred<void>();
      const rival = prisma.$transaction(async (tx) => {
        // Only the transfer's own session may notice the deadlock, so it is the one aborted.
        await tx.$executeRaw`SET LOCAL deadlock_timeout = '30s'`;
        await tx.$queryRaw`SELECT 1 FROM stock_balances WHERE material_id = ${other}::uuid AND location_id = ${main}::uuid FOR UPDATE`;
        held.resolve();
        await release.promise;
        await tx.$queryRaw`SELECT 1 FROM stock_balances WHERE material_id = ${connector}::uuid AND location_id = ${main}::uuid FOR UPDATE`;
      }, { timeout: 30_000 });
      await held.promise;

      const transfer = post(stock, '/transfers', {
        fromLocationId: main, toLocationId: crewLoc, remarks: 'Opposite order',
        items: [{ materialId: connector, quantity: 5 }, { materialId: other, quantity: 5 }],
      }).then((r) => r);
      await untilBlocked(prisma); // the transfer holds (connector, main) and waits for (other, main)
      release.resolve();
      const [res] = await Promise.all([transfer, rival]);
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/retry/i);
      expect(await prisma.transfer.count()).toBe(0);
      expect(await balance(connector, main)).toBe(50);
    }, 60_000);
  });

  describe('lock-order conflicts on reels', () => {
    it('answers 409 when a reel correction is chosen as the deadlock victim', async () => {
      await stockMain();
      const reel = await reelId();
      const held = deferred<void>();
      const release = deferred<void>();
      const rival = prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL deadlock_timeout = '30s'`;
        await tx.$queryRaw`SELECT 1 FROM stock_balances WHERE material_id = ${cable}::uuid AND location_id = ${main}::uuid FOR UPDATE`;
        held.resolve();
        await release.promise;
        await tx.$queryRaw`SELECT 1 FROM reels WHERE id = ${reel}::uuid FOR UPDATE`;
      }, { timeout: 30_000 });
      await held.promise;
      // The correction locks the reel row, then waits for the balance row the rival holds.
      const fix = post(stock, '/stock-adjustments', { kind: 'REEL_SET', reelId: reel, meters: 1500, expectedMeters: 2000, reason: 'Measured' }).then((r) => r);
      await untilBlocked(prisma);
      release.resolve();
      const [res] = await Promise.all([fix, rival]);
      expect(res.status).toBe(409);
      expect((await prisma.reel.findUniqueOrThrow({ where: { id: reel } })).remainingMeters).toBe(2000);
      expect(await prisma.stockAdjustment.count()).toBe(0);
    }, 60_000);
  });

  describe('transfers by number', () => {
    it('moves serials and reels named by number', async () => {
      await stockMain();
      await post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'Issue', items: [
        { materialId: modem, serialNos: ['SN-A', 'SN-B'] }, { materialId: cable, reelNos: ['R-1'] },
      ] }).expect(201);
      expect(await balance(modem, crewLoc)).toBe(2);
    });

    it('rejects the whole transfer and names every bad number with its reason', async () => {
      await stockCrew(); // SN-A, SN-B now at crewLoc
      await prisma.serial.update({ where: { id: await serialId('SN-C') }, data: { status: 'DEFECTIVE' } });
      const r = await post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'x', items: [
        { materialId: modem, serialNos: ['SN-A', 'SN-C', 'NOPE'] },
      ] }).expect(409);
      expect(r.body.message).toBe('3 item(s) are not in stock at the source location');
      expect(r.body.invalid).toHaveLength(3);
      expect(r.body.invalid).toEqual(expect.arrayContaining([
        { value: 'SN-A', reason: 'WRONG_LOCATION', locationId: crewLoc },
        { value: 'SN-C', reason: 'NOT_GOOD' },
        { value: 'NOPE', reason: 'NOT_FOUND' },
      ]));
      expect(await balance(modem, crewLoc)).toBe(2); // nothing moved
    });

    it('returns the same body shape on the ID path, and refuses both forms or duplicates in one item', async () => {
      await stockCrew();
      const a = await serialId('SN-A');
      const r = await post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'x', items: [{ materialId: modem, serialIds: [a] }] }).expect(409);
      expect(r.body.invalid).toEqual([{ value: a, reason: 'WRONG_LOCATION', locationId: crewLoc }]);
      await post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'x', items: [{ materialId: modem, serialIds: [a], serialNos: ['SN-C'] }] }).expect(400);
      await post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'x', items: [{ materialId: modem, serialNos: ['SN-C', 'SN-C'] }] }).expect(400);
    });
  });

  describe('number matching ignores case', () => {
    it('moves a serial sent in other case, refuses case-only duplicates, and looks it up', async () => {
      await stockMain();
      const t = { fromLocationId: main, toLocationId: crewLoc, remarks: 'x' };
      await post(stock, '/transfers', { ...t, items: [{ materialId: modem, serialNos: ['SN-A', 'sn-a'] }] }).expect(400);
      await post(stock, '/transfers', { ...t, items: [{ materialId: modem, serialNos: ['sn-a'] }] }).expect(201);
      expect((await prisma.serial.findFirstOrThrow({ where: { serialNo: 'SN-A' } })).locationId).toBe(crewLoc);
      const r = await post(stock, '/serials/lookup', { serialNos: ['sn-c'] }).expect(200);
      expect(r.body.found.map((x: any) => x.serialNo)).toEqual(['SN-C']);
      expect(r.body.missing).toEqual([]);
    });
  });

  describe('usage', () => {
    it('draws from the crew’s location once the job is done, and reverses without deleting', async () => {
      await stockCrew();
      const jo = await resolvedJo();
      const items = [
        { materialId: modem, serialId: await serialId('SN-A') },
        { materialId: cable, reelId: await reelId(), meters: 30 },
        { materialId: connector, quantity: 5 },
      ];
      await post(dispatcher, `/job-orders/${jo}/usage`, { items }).expect(409);
      await resolve(jo);

      await post(dispatcher, `/job-orders/${jo}/usage`, { items }).expect(201);
      expect([await balance(modem, crewLoc), await balance(cable, crewLoc), await balance(connector, crewLoc)]).toEqual([1, 1970, 35]);
      expect(await prisma.serial.findFirstOrThrow({ where: { serialNo: 'SN-A' } })).toMatchObject({ status: 'INSTALLED', locationId: null, customerId: customer, jobOrderId: jo });
      expect((await prisma.jobOrder.findUniqueOrThrow({ where: { id: jo } })).materialsEncodedAt).not.toBeNull();
      await post(dispatcher, `/job-orders/${jo}/usage`, { items }).expect(409);

      await post(dispatcher, `/job-orders/${jo}/usage/reverse`, { reason: 'Wrong materials' }).expect(200);
      expect([await balance(modem, crewLoc), await balance(cable, crewLoc), await balance(connector, crewLoc)]).toEqual([2, 2000, 40]);
      expect(await prisma.serial.findFirstOrThrow({ where: { serialNo: 'SN-A' } })).toMatchObject({ status: 'GOOD', locationId: crewLoc, jobOrderId: null });
      expect((await prisma.jobOrder.findUniqueOrThrow({ where: { id: jo } })).materialsEncodedAt).toBeNull();
      await post(dispatcher, `/job-orders/${jo}/usage/reverse`, { reason: 'Wrong materials' }).expect(404);

      // Re-encode after a reversal; both usages stay on record.
      await post(dispatcher, `/job-orders/${jo}/usage`, { items }).expect(201);
      const [undone, live] = await get(dispatcher, `/job-orders/${jo}/usage`);
      expect([!!undone.reversedAt, !!live.reversedAt]).toEqual([true, false]);
      // Same shape as GET /usages: names and lines with units, for the job order's Materials section.
      expect(undone).toMatchObject({ reversalReason: 'Wrong materials', reversedBy: { firstName: expect.any(String) } });
      expect(live.location.name).toEqual(expect.any(String));
      expect(live.lines.map((l: { material: { unit: { name: string } }; quantity: number; serial: { serialNo: string } | null }) => [l.quantity, l.serial?.serialNo ?? null, l.material.unit.name])).toEqual([
        [-1, 'SN-A', expect.any(String)],
        [-30, null, expect.any(String)],
        [-5, null, expect.any(String)],
      ]);

      // The crew on the latest attempt names the default location the screen preselects.
      const dispatches = await get(dispatcher, `/job-orders/${jo}/dispatches`);
      expect(dispatches.at(-1).crew.stockLocationId).toBe(crewLoc);
    });

    it('rejects a usage reversal while its reel is at another location', async () => {
      await stockCrew();
      const jo = await resolvedJo();
      await resolve(jo);
      const reel = await reelId();
      const usage = await id(post(dispatcher, `/job-orders/${jo}/usage`, {
        items: [{ materialId: connector, quantity: 5 }, { materialId: cable, reelId: reel, meters: 30 }],
      }));
      const transferReel = (fromLocationId: string, toLocationId: string) =>
        post(stock, '/transfers', { fromLocationId, toLocationId, remarks: 'Relocate reel', items: [{ materialId: cable, reelIds: [reel] }] }).expect(201);
      await transferReel(crewLoc, main);

      const undo = () => post(dispatcher, `/job-orders/${jo}/usage/reverse`, { reason: 'Wrong materials', usageId: usage });
      const blocked = await undo().expect(409);
      expect(blocked.body.message).toContain('reel has moved');
      expect(await prisma.reel.findUniqueOrThrow({ where: { id: reel } })).toMatchObject({ locationId: main, remainingMeters: 1970 });
      expect([await balance(cable, crewLoc), await balance(cable, main), await balance(connector, crewLoc)]).toEqual([0, 1970, 35]);
      expect(await prisma.stockMovement.count({ where: { sourceId: usage, type: 'USAGE_REVERSAL' } })).toBe(0);
      expect(await prisma.usage.findUniqueOrThrow({ where: { id: usage } })).toMatchObject({ reversedAt: null });

      await transferReel(main, crewLoc);
      await undo().expect(200);
      expect(await prisma.reel.findUniqueOrThrow({ where: { id: reel } })).toMatchObject({ locationId: crewLoc, remainingMeters: 2000 });
      expect([await balance(cable, crewLoc), await balance(cable, main), await balance(connector, crewLoc)]).toEqual([2000, 0, 40]);
    });

    it('checks stock at the location and returns a replaced unit as defective', async () => {
      await stockCrew();
      const jo1 = await resolvedJo();
      await resolve(jo1);
      await post(dispatcher, `/job-orders/${jo1}/usage`, { items: [{ materialId: connector, quantity: 41 }] }).expect(409);
      await post(dispatcher, `/job-orders/${jo1}/usage`, { items: [{ materialId: modem, serialId: await serialId('SN-C') }] }).expect(409);
      expect(await prisma.usage.count()).toBe(0);
      const original = await serialId('SN-A');
      const installation = await id(post(dispatcher, `/job-orders/${jo1}/usage`, { items: [{ materialId: modem, serialId: original }] }));

      const jo2 = await resolvedJo();
      await resolve(jo2);
      const replacement = await serialId('SN-B');
      const swap = { materialId: modem, serialId: replacement, oldSerialId: original };
      const swapUsage = await id(post(dispatcher, `/job-orders/${jo2}/usage`, { items: [swap] }));
      const readSerial = (id: string) => prisma.serial.findUniqueOrThrow({ where: { id } });
      expect(await readSerial(original)).toMatchObject({ status: 'DEFECTIVE', locationId: crewLoc, customerId: null, jobOrderId: null });
      expect(await balance(modem, crewLoc)).toBe(0);
      const ledger = await get(viewer, `/stock/movements?sourceId=${swapUsage}`);
      const pullOut = ledger.find((movement: { type: string }) => movement.type === 'PULL_OUT');
      expect(pullOut).toMatchObject({ serialId: original, quantity: 0 });
      expect(pullOut).not.toHaveProperty('previousCustomerId');
      expect(pullOut).not.toHaveProperty('previousJobOrderId');

      const swapReverse = `/job-orders/${jo2}/usage/reverse`;
      await post(viewer, swapReverse, { reason: 'Wrong materials' }).expect(403);
      await post(adminB, swapReverse, { reason: 'Wrong materials' }).expect(404);
      await post(dispatcher, swapReverse, { reason: 'Wrong materials' }).expect(200);
      const reinstalled = await readSerial(original);
      expect(reinstalled).toMatchObject({ status: 'INSTALLED', locationId: null, customerId: customer });
      expect(await balance(modem, crewLoc)).toBe(1);
      await post(dispatcher, `/job-orders/${jo1}/usage/reverse`, { reason: 'Undo installation' }).expect(200);
      expect(reinstalled.jobOrderId).toBe(jo1);
      const inStock = { status: 'GOOD', locationId: crewLoc, customerId: null, jobOrderId: null };
      expect(await readSerial(original)).toMatchObject(inStock);
      expect(await readSerial(replacement)).toMatchObject(inStock);
      expect(await balance(modem, crewLoc)).toBe(2);
      expect(await balance(modem, main)).toBe(1);
      const movements = await prisma.stockMovement.findMany({
        where: { tenantId: tenantA, sourceType: 'USAGE' },
        orderBy: { id: 'asc' },
        select: { sourceId: true, type: true, serialId: true, quantity: true, locationId: true, materialId: true },
      });
      expect(movements).toEqual([
        { sourceId: installation, type: 'USAGE', serialId: original, quantity: -1, locationId: crewLoc, materialId: modem },
        { sourceId: swapUsage, type: 'USAGE', serialId: replacement, quantity: -1, locationId: crewLoc, materialId: modem },
        { sourceId: swapUsage, type: 'PULL_OUT', serialId: original, quantity: 0, locationId: crewLoc, materialId: modem },
        { sourceId: swapUsage, type: 'USAGE_REVERSAL', serialId: replacement, quantity: 1, locationId: crewLoc, materialId: modem },
        { sourceId: swapUsage, type: 'USAGE_REVERSAL', serialId: original, quantity: 0, locationId: crewLoc, materialId: modem },
        { sourceId: installation, type: 'USAGE_REVERSAL', serialId: original, quantity: 1, locationId: crewLoc, materialId: modem },
      ]);
    });

    it.each([
      { first: 'replacement', second: 'replacement', sharedLocation: false },
      { first: 'recovery', second: 'replacement', sharedLocation: false },
      { first: 'replacement', second: 'recovery', sharedLocation: false },
      { first: 'replacement', second: 'replacement', sharedLocation: true },
    ] as const)('allows only the $first to commit before the $second (shared location: $sharedLocation)', async ({ first, second, sharedLocation }) => {
      await stockCrew();
      const original = await serialId('SN-A');
      const vanUnit = await serialId('SN-B');
      const mainUnit = await serialId('SN-C');
      if (sharedLocation) {
        await post(stock, '/transfers', {
          fromLocationId: main, toLocationId: crewLoc, remarks: 'Issue another replacement', items: [{ materialId: modem, serialIds: [mainUnit] }],
        }).expect(201);
      }
      const winningLocation = sharedLocation ? crewLoc : main;
      const installJo = await resolvedJo();
      const losingJo = second === 'replacement' ? await resolvedJo() : undefined;
      const winningJo = first === 'replacement' ? await resolvedJo() : undefined;
      for (const jo of [installJo, losingJo, winningJo]) {
        if (jo) await resolve(jo);
      }
      const usagePath = (jo: string) => `/job-orders/${jo}/usage`;
      await post(dispatcher, usagePath(installJo), { items: [{ materialId: modem, serialId: original }] }).expect(201);
      const swap = (jo: string, serialId: string, locationId: string) =>
        post(dispatcher, usagePath(jo), { locationId, items: [{ materialId: modem, serialId, oldSerialId: original }] });
      const recoveryPath = '/terminated-subscriber-recoveries';
      const recovery = { customerId: customer, serialId: original, locationId: main, pulledOutAt: '2026-11-21T00:00:00.000Z' };
      const recover = () => post(stock, recoveryPath, recovery);
      const ready = deferred<void>();
      const release = deferred<void>();
      const blocker = prisma.$transaction(async (tx) => {
        if (sharedLocation) {
          await tx.$queryRaw`SELECT material_id FROM stock_balances WHERE material_id = ${modem}::uuid AND location_id = ${crewLoc}::uuid FOR UPDATE`;
        } else {
          await tx.$queryRaw`SELECT id FROM serials WHERE id = ${original}::uuid FOR UPDATE`;
        }
        ready.resolve();
        await release.promise;
      }, { timeout: 12_000 });
      const blockedStatement = sharedLocation ? '%UPDATE stock_balances%' : 'UPDATE %serials%';
      const waitForWriters = (count: number) => vi.waitFor(async () => {
        const [result] = await prisma.$queryRaw<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE ${blockedStatement}
        `;
        expect(result.waiting).toBe(count);
      }, { timeout: 3_000 });
      const responses: Promise<request.Response>[] = [];
      try {
        await Promise.race([ready.promise, blocker]);
        responses.push((winningJo ? swap(winningJo, mainUnit, winningLocation) : recover()).then((res) => res));
        await waitForWriters(1);
        responses.push((losingJo ? swap(losingJo, vanUnit, crewLoc) : recover()).then((res) => res));
        await waitForWriters(2);
      } finally {
        release.resolve();
        await blocker;
        await Promise.all(responses);
      }
      const [winner, loser] = await Promise.all(responses);
      expect([winner.status, loser.status]).toEqual([201, 409]);
      expect((await prisma.usage.findMany({ select: { jobOrderId: true }, orderBy: { id: 'asc' } })).map((usage) => usage.jobOrderId))
        .toEqual(winningJo ? [installJo, winningJo] : [installJo]);
      if (losingJo) expect(await prisma.jobOrder.findUniqueOrThrow({ where: { id: losingJo } })).toMatchObject({ materialsEncodedAt: null });
      expect(await prisma.serial.findUniqueOrThrow({ where: { id: vanUnit } })).toMatchObject({ status: 'GOOD', locationId: crewLoc, customerId: null, jobOrderId: null });
      expect(await prisma.serial.findUniqueOrThrow({ where: { id: original } })).toMatchObject({
        status: winningJo ? 'DEFECTIVE' : 'TERMINATED', locationId: winningLocation, customerId: null, jobOrderId: null,
      });
      expect(await prisma.serial.findUniqueOrThrow({ where: { id: mainUnit } })).toMatchObject(winningJo
        ? { status: 'INSTALLED', locationId: null, customerId: customer, jobOrderId: winningJo }
        : { status: 'GOOD', locationId: main, customerId: null, jobOrderId: null });
      expect(await balance(modem, crewLoc)).toBe(1);
      expect(await balance(modem, main)).toBe(winningJo ? 0 : 1);
      expect(await prisma.terminatedSubscriberRecovery.count()).toBe(winningJo ? 0 : 1);
      const movements = await prisma.stockMovement.findMany({
        where: { tenantId: tenantA, sourceType: { in: ['USAGE', 'TERMINATION'] } },
        orderBy: { id: 'asc' },
        select: { type: true, serialId: true, quantity: true, locationId: true },
      });
      expect(movements).toEqual([
        { type: 'USAGE', serialId: original, quantity: -1, locationId: crewLoc },
        ...(winningJo ? [
          { type: 'USAGE', serialId: mainUnit, quantity: -1, locationId: winningLocation },
          { type: 'PULL_OUT', serialId: original, quantity: 0, locationId: winningLocation },
        ] : [{ type: 'TERMINATION', serialId: original, quantity: 0, locationId: main }]),
      ]);
    }, 15_000);

    it.each([true, false])('refuses to undo a historical swap without recorded installation provenance (serial retained: %s)', async (retained) => {
      await stockCrew();
      const original = await serialId('SN-A');
      const replacement = await serialId('SN-B');
      const priorJo = await resolvedJo();
      await resolve(priorJo);
      await post(dispatcher, `/job-orders/${priorJo}/usage`, { items: [{ materialId: modem, serialId: original }] }).expect(201);
      const jo = await resolvedJo();
      await resolve(jo);
      const path = `/job-orders/${jo}/usage`;
      const usage = await id(post(dispatcher, path, { items: [{ materialId: modem, serialId: replacement }] }));
      // Historical data has a defective unit and a zero movement but no prior assignment.
      const old = await prisma.serial.findUniqueOrThrow({ where: { id: original } });
      await prisma.serial.update({
        where: { id: original }, data: { status: 'DEFECTIVE', locationId: crewLoc, customerId: null, jobOrderId: null },
      });
      await prisma.stockMovement.create({
        data: {
          tenantId: tenantA, type: 'PULL_OUT', materialId: modem, locationId: crewLoc, quantity: 0,
          serialId: retained ? original : null, sourceType: 'USAGE', sourceId: usage, createdById: old.createdById,
        },
      });
      const before = await prisma.stockMovement.findMany({ where: { sourceId: usage }, orderBy: { id: 'asc' } });
      const response = await post(dispatcher, `${path}/reverse`, { reason: 'Historical correction' }).expect(409);
      expect(response.body.message).toMatch(/previous installation/);
      expect(await prisma.usage.findUniqueOrThrow({ where: { id: usage } })).toMatchObject({ reversedAt: null });
      expect(await prisma.serial.findUniqueOrThrow({ where: { id: original } })).toMatchObject({ status: 'DEFECTIVE', jobOrderId: null, locationId: crewLoc });
      expect(await prisma.serial.findUniqueOrThrow({ where: { id: replacement } })).toMatchObject({ status: 'INSTALLED', jobOrderId: jo, customerId: customer });
      expect(await balance(modem, crewLoc)).toBe(0);
      expect(await prisma.stockMovement.findMany({ where: { sourceId: usage }, orderBy: { id: 'asc' } })).toEqual(before);
    });

    it('undoes a swap when the previous installation had a customer and no job order', async () => {
      await stockCrew();
      const original = await serialId('SN-A');
      const replacement = await serialId('SN-B');
      const priorJo = await resolvedJo();
      await resolve(priorJo);
      await post(dispatcher, `/job-orders/${priorJo}/usage`, { items: [{ materialId: modem, serialId: original }] }).expect(201);
      // The assignment, as imported, can have a customer without a linked job order.
      await prisma.serial.update({ where: { id: original }, data: { jobOrderId: null } });
      const jo = await resolvedJo();
      await resolve(jo);
      const path = `/job-orders/${jo}/usage`;
      await post(dispatcher, path, { items: [{ materialId: modem, serialId: replacement, oldSerialId: original }] }).expect(201);
      await post(dispatcher, `${path}/reverse`, { reason: 'Wrong materials' }).expect(200);
      expect(await prisma.serial.findUniqueOrThrow({ where: { id: original } })).toMatchObject({
        status: 'INSTALLED', customerId: customer, jobOrderId: null, locationId: null,
      });
      expect(await balance(modem, crewLoc)).toBe(1);
    });

    it.each(['same line', 'earlier line'] as const)('rejects a swap of a serial installed on the %s of its own usage', async (line) => {
      await stockCrew();
      const original = await serialId('SN-A');
      const replacement = await serialId('SN-B');
      const jo = await resolvedJo();
      await resolve(jo);
      const items = line === 'same line'
        ? [{ materialId: modem, serialId: original, oldSerialId: original.toUpperCase() }]
        : [{ materialId: modem, serialId: original }, { materialId: modem, serialId: replacement, oldSerialId: original }];
      await post(dispatcher, `/job-orders/${jo}/usage`, { items }).expect(400);
      expect(await prisma.usage.count()).toBe(0);
      expect(await prisma.stockMovement.count({ where: { sourceType: 'USAGE' } })).toBe(0);
      expect(await balance(modem, crewLoc)).toBe(2);
      expect(await prisma.serial.findUniqueOrThrow({ where: { id: original } })).toMatchObject({
        status: 'GOOD', locationId: crewLoc, customerId: null, jobOrderId: null,
      });
    });
  });

  describe('delivery documents, serial links and summary', () => {
    it('stores office documents by content, privately, on the delivery', async () => {
      await stockMain();
      const delivery = (await prisma.delivery.findFirstOrThrow()).id;
      const xlsx = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(26), Buffer.from('[Content_Types].xml')]);
      const upload = (auth: string, bytes: Buffer, name: string) =>
        http().post(`/deliveries/${delivery}/files`).set('Authorization', auth).attach('file', bytes, name);
      const file = (await upload(stock, xlsx, 'dr.xlsx').expect(201)).body;
      expect(file.mimeType).toMatch(/spreadsheetml/);
      await upload(stock, Buffer.from('MZ\x90\x00 executable'), 'dr.xlsx').expect(400);
      await upload(adminB, xlsx, 'dr.xlsx').expect(404);

      const res = await http().get(`/deliveries/${delivery}/files/${file.id}`).set('Authorization', viewer).buffer(true).expect(200);
      expect(res.headers['content-disposition']).toMatch(/^attachment/);
      const detail = await get(viewer, `/deliveries/${delivery}`);
      expect([detail.movements.length, detail.files.length]).toEqual([5, 1]);
    });

    it('links the JO’s serial text to the installed unit, and unlinks on reversal', async () => {
      await stockCrew();
      const jo = await resolvedJo();
      await resolve(jo);
      await prisma.jobOrder.update({ where: { id: jo }, data: { modemSerialNumber: ' sn-a ' } });
      await post(dispatcher, `/job-orders/${jo}/usage`, { items: [{ materialId: modem, serialId: await serialId('SN-A') }] }).expect(201);
      expect(await prisma.jobOrder.findUniqueOrThrow({ where: { id: jo } })).toMatchObject({ modemSerialId: await serialId('SN-A'), bundleBoxSerialId: null });
      await post(dispatcher, `/job-orders/${jo}/usage/reverse`, { reason: 'Wrong materials' }).expect(200);
      expect((await prisma.jobOrder.findUniqueOrThrow({ where: { id: jo } })).modemSerialId).toBeNull();
    });

    it('summarizes usable stock by location type and non-usable serials by status', async () => {
      await stockCrew();
      const jo = await resolvedJo();
      await resolve(jo);
      await post(dispatcher, `/job-orders/${jo}/usage`, { items: [{ materialId: modem, serialId: await serialId('SN-A') }] }).expect(201);
      const rows = await get(viewer, '/stock/summary');
      expect(rows.find((r: { code: string }) => r.code === 'ONU-1')).toMatchObject({
        usable: { warehouse: 1, crew: 1, other: 0 },
        serials: { installed: 1, defective: 0, pulledOut: 0, terminated: 0 },
      });
      expect(rows.find((r: { code: string }) => r.code === 'DROP-1').usable).toEqual({ warehouse: 0, crew: 2000, other: 0 });
      expect(await get(adminB, '/stock/summary')).toEqual([]);
    });
  });

  describe('recovered units', () => {
    const recoveries = '/terminated-subscriber-recoveries';
    const locations = `${recoveries}/locations`;
    const lookup = `${recoveries}/serial-lookup`;

    async function installedRecovery() {
      await stockCrew();
      const jo = await resolvedJo();
      await resolve(jo);
      const installed = await serialId('SN-B');
      await post(dispatcher, `/job-orders/${jo}/usage`, { items: [{ materialId: modem, serialId: installed }] }).expect(201);
      return { customerId: customer, serialId: installed, locationId: main, pulledOutAt: new Date().toISOString() };
    }

    const snapshot = async () => ({
      recoveries: await prisma.terminatedSubscriberRecovery.findMany({ orderBy: { id: 'asc' } }),
      movements: await prisma.stockMovement.findMany({ orderBy: { id: 'asc' } }),
      serials: await prisma.serial.findMany({ orderBy: { id: 'asc' } }),
      balances: await prisma.stockBalance.findMany({ orderBy: [{ materialId: 'asc' }, { locationId: 'asc' }] }),
    });

    it('recovery lookups return only eligible tenant choices', async () => {
      const body = await installedRecovery();
      const bc = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'BC_OFFICER' }));
      const query = { customerId: customer, serialNo: ' sn-b ' };
      const find = async (overrides: Partial<typeof query> = {}) => (await post(bc, lookup, { ...query, ...overrides }).expect(200)).body;
      expect(await find()).toEqual([{ id: body.serialId, serialNo: 'SN-B', materialCode: 'ONU-1' }]);
      expect(await find({ serialNo: 'SN-' })).toEqual([]);
      expect(await find({ serialNo: 'SN-C' })).toEqual([]);
      const other = await id(post(admin, '/customers', { firstName: 'Other', lastName: 'Customer' }));
      expect(await find({ customerId: other })).toEqual([]);

      const { unitId } = await prisma.material.findUniqueOrThrow({ where: { id: modem } });
      const box = await id(post(stock, '/materials', { code: 'BOX-1', description: 'Box', unitId, kind: 'SERIALIZED' }));
      await post(stock, '/deliveries', { locationId: main, deliveryDate: '2026-11-21', items: [{ materialId: box, serials: [{ serialNo: 'SN-B' }] }] }).expect(201);
      const duplicate = await prisma.serial.findFirstOrThrow({ where: { materialId: box } });
      await prisma.serial.update({ where: { id: duplicate.id }, data: { status: 'INSTALLED', customerId: customer, locationId: null } });
      expect(await find()).toEqual([
        { id: duplicate.id, serialNo: 'SN-B', materialCode: 'BOX-1' },
        { id: body.serialId, serialNo: 'SN-B', materialCode: 'ONU-1' },
      ]);
      await post(bc, lookup, { ...query, customerId: 'not-a-uuid' }).expect(400);
      await post(bc, lookup, { ...query, serialNo: '   ' }).expect(400);
      await post(bc, lookup, { ...query, serialNo: 'S'.repeat(101) }).expect(400);

      await post(stock, '/stock-locations', { name: 'Closed', type: 'OTHER', isActive: false }).expect(201);
      expect(await get(bc, locations)).toEqual([{ id: crewLoc, name: 'Crew 1 van' }, { id: main, name: 'Main' }]);
      const recoveryId = await id(post(bc, recoveries, body));
      await http().patch(`/stock-locations/${main}`).set('Authorization', stock).send({ isActive: false }).expect(200);
      expect(await get(bc, locations)).toEqual([{ id: crewLoc, name: 'Crew 1 van' }]);
      expect(await get(bc, recoveries)).toEqual([expect.objectContaining({ id: recoveryId, location: { name: 'Main' } })]);

      await prisma.customer.update({ where: { id: customer }, data: { deletedAt: new Date() } });
      expect(await find()).toEqual([]);
    });

    it('BC can recover in its tenant without stock access', async () => {
      const body = await installedRecovery();
      const officer = await createUser(prisma, { tenantId: tenantA, role: 'BC_OFFICER' });
      const bc = await bearer(app, officer);
      const before = await snapshot();
      const created = (await post(bc, recoveries, body).expect(201)).body;
      expect(created).toMatchObject({ ...body, tenantId: tenantA, createdById: officer.id });
      expect(await get(bc, recoveries)).toEqual([expect.objectContaining({
        id: created.id, createdBy: { firstName: officer.firstName, lastName: officer.lastName },
      })]);
      const after = await snapshot();
      expect(after.serials.find((serial) => serial.id === body.serialId)).toMatchObject({
        status: 'TERMINATED', locationId: main, customerId: null, jobOrderId: null,
      });
      expect(after.movements.filter((movement) => movement.sourceId === created.id)).toEqual([
        expect.objectContaining({ type: 'TERMINATION', quantity: 0, serialId: body.serialId, locationId: main, createdById: officer.id }),
      ]);
      expect(after.balances).toEqual(before.balances);
      for (const url of ['/serials', '/stock-locations', '/materials', '/stock/summary', '/stock/balances', '/stock/movements']) {
        await http().get(url).set('Authorization', bc).expect(403);
      }
      await post(bc, '/serials/lookup', { serialNos: ['SN-B'] }).expect(403);
      await post(bc, '/deliveries', { locationId: main, deliveryDate: '2026-11-21', items: [{ materialId: modem, serials: [{ serialNo: 'NEW' }] }] }).expect(403);
    });

    it('recovery permissions and tenant scope reject forged requests', async () => {
      const body = await installedRecovery();
      const bc = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'BC_OFFICER' }));
      const foreignCustomer = await id(post(adminB, '/customers', { firstName: 'Foreign', lastName: 'Customer' }));
      const foreignLocation = await id(post(adminB, '/stock-locations', { name: 'Foreign warehouse', type: 'WAREHOUSE' }));
      const foreignUnit = await id(post(adminB, '/units', { name: 'pc' }));
      const foreignMaterial = await id(post(adminB, '/materials', { code: 'FOREIGN', description: 'Foreign ONU', unitId: foreignUnit, kind: 'SERIALIZED' }));
      await post(adminB, '/deliveries', { locationId: foreignLocation, deliveryDate: '2026-11-21', items: [{ materialId: foreignMaterial, serials: [{ serialNo: 'SN-B' }, { serialNo: 'SN-FOREIGN' }] }] }).expect(201);
      await prisma.serial.updateMany({ where: { materialId: foreignMaterial }, data: { status: 'INSTALLED', customerId: foreignCustomer, locationId: null } });
      const foreignSerial = await serialId('SN-FOREIGN');
      const foreignRecovery = await id(post(adminB, recoveries, { ...body, customerId: foreignCustomer, serialId: foreignSerial, locationId: foreignLocation }));
      const foreignInstalled = await prisma.serial.findFirstOrThrow({ where: { materialId: foreignMaterial, serialNo: 'SN-B' } });
      const inactive = await id(post(stock, '/stock-locations', { name: 'Closed', type: 'OTHER', isActive: false }));
      const query = { customerId: customer, serialNo: 'SN-B' };
      expect((await post(bc, lookup, { ...query, customerId: foreignCustomer, tenantId: tenantB }).expect(200)).body).toEqual([]);
      expect((await post(bc, lookup, { ...query, tenantId: tenantB }).expect(200)).body).toEqual([
        { id: body.serialId, serialNo: 'SN-B', materialCode: 'ONU-1' },
      ]);
      expect(await get(bc, `${recoveries}?tenantId=${tenantB}&locationId=${foreignLocation}`)).toEqual([]);
      expect(await get(bc, `${recoveries}?tenantId=${tenantB}`)).toEqual([]);
      expect(await get(bc, `${locations}?tenantId=${tenantB}`)).toEqual([{ id: crewLoc, name: 'Crew 1 van' }, { id: main, name: 'Main' }]);
      expect(await get(root, `${locations}?tenantId=${tenantB}`)).toEqual([{ id: foreignLocation, name: 'Foreign warehouse' }]);
      expect(await get(root, `${recoveries}?tenantId=${tenantB}`)).toEqual([expect.objectContaining({ id: foreignRecovery })]);
      expect((await post(root, lookup, { ...query, tenantId: tenantA }).expect(200)).body).toHaveLength(1);
      await http().get(locations).set('Authorization', root).expect(400);
      await post(root, lookup, query).expect(400);

      const before = await snapshot();
      await post(bc, recoveries, { ...body, locationId: foreignLocation }).expect(404);
      await post(bc, recoveries, { ...body, customerId: foreignCustomer }).expect(400);
      await post(bc, recoveries, { ...body, serialId: foreignInstalled.id }).expect(409);
      await post(bc, recoveries, { ...body, locationId: inactive }).expect(404);
      await http().get(recoveries).set('Authorization', dispatcher).expect(403);
      await http().get(locations).expect(401);
      await http().get(recoveries).expect(401);
      await http().post(lookup).send(query).expect(401);
      await http().post(recoveries).send(body).expect(401);
      expect(await get(viewer, recoveries)).toEqual([]);

      await http().put('/role-restrictions').set('Authorization', admin)
        .send({ role: 'BC_OFFICER', module: 'TERMINATED_SUBSCRIBERS', restricted: true }).expect(200);
      await http().get(recoveries).set('Authorization', bc).expect(403);
      for (const auth of [dispatcher, viewer, bc]) {
        await http().get(locations).set('Authorization', auth).expect(403);
        await post(auth, lookup, query).expect(403);
        await post(auth, recoveries, body).expect(403);
      }
      expect(await snapshot()).toEqual(before);
    });

    it('receives a pulled-out unit once, as PULLED_OUT, and locks its serial text', async () => {
      await stockCrew();
      const install = await resolvedJo();
      await resolve(install);
      await post(dispatcher, `/job-orders/${install}/usage`, { items: [{ materialId: modem, serialId: await serialId('SN-A') }] }).expect(201);

      const mpo = await resolvedJo('MODEM_PULL_OUT');
      const body = { serialId: await serialId('SN-A'), locationId: main };
      await post(dispatcher, `/job-orders/${mpo}/modem-pull-out/receive`, body).expect(409);
      await resolve(mpo);
      await post(dispatcher, `/job-orders/${mpo}/modem-pull-out/receive`, { ...body, serialId: await serialId('SN-B') }).expect(409);
      await post(dispatcher, `/job-orders/${mpo}/modem-pull-out/receive`, body).expect(200);
      expect(await prisma.serial.findFirstOrThrow({ where: { serialNo: 'SN-A' } })).toMatchObject({ status: 'PULLED_OUT', locationId: main, customerId: null });
      expect((await prisma.jobOrder.findUniqueOrThrow({ where: { id: mpo } })).materialsEncodedAt).not.toBeNull();
      expect(await balance(modem, main)).toBe(1);
      await post(dispatcher, `/job-orders/${mpo}/modem-pull-out/receive`, body).expect(409);
      await http().put(`/job-orders/${mpo}/modem-pull-out`).set('Authorization', dispatcher).send({ serialNumber: 'X' }).expect(409);
    });

    it('records a terminated subscriber’s unit once, as TERMINATED', async () => {
      await stockCrew();
      const jo = await resolvedJo();
      await resolve(jo);
      await post(dispatcher, `/job-orders/${jo}/usage`, { items: [{ materialId: modem, serialId: await serialId('SN-B') }] }).expect(201);
      const body = { customerId: customer, serialId: await serialId('SN-B'), locationId: main, pulledOutAt: new Date().toISOString(), crewName: 'Crew 1' };
      await post(viewer, '/terminated-subscriber-recoveries', body).expect(403);
      await post(admin, '/terminated-subscriber-recoveries', { ...body, serialId: await serialId('SN-C') }).expect(409);
      await post(admin, '/terminated-subscriber-recoveries', body).expect(201);
      expect(await prisma.serial.findFirstOrThrow({ where: { serialNo: 'SN-B' } })).toMatchObject({ status: 'TERMINATED', locationId: main });
      await post(admin, '/terminated-subscriber-recoveries', body).expect(409);
      expect(await get(viewer, '/terminated-subscriber-recoveries')).toHaveLength(1);
      expect(await get(adminB, '/terminated-subscriber-recoveries')).toEqual([]);
    });
  });

  describe('adjustments and views', () => {
    it('adjust bulk only, within stock, and stay in the tenant', async () => {
      await stockMain();
      await post(stock, '/stock-adjustments', { materialId: connector, locationId: main, quantityDelta: -3, reason: 'Count' }).expect(201);
      expect(await balance(connector, main)).toBe(47);
      await post(stock, '/stock-adjustments', { materialId: connector, locationId: main, quantityDelta: -100, reason: 'Count' }).expect(409);
      await post(stock, '/stock-adjustments', { materialId: modem, locationId: main, quantityDelta: 1, reason: 'Count' }).expect(400);
      await post(dispatcher, '/stock-adjustments', { materialId: connector, locationId: main, quantityDelta: 1, reason: 'x' }).expect(403);

      expect(await get(viewer, `/stock/balances?locationId=${main}`)).toHaveLength(3);
      expect(await get(adminB, '/stock/balances')).toEqual([]);
      expect(await get(adminB, '/serials')).toEqual([]);
      expect(await get(stock, `/stock/movements?materialId=${connector}`)).toHaveLength(2);
    });
  });

  describe('super admin tenant and names', () => {
    it('requires a super admin to name the tenant on warehouse reads, and scopes to it', async () => {
      await stockMain();
      for (const url of ['/stock/summary', '/stock/movements', '/serials', '/deliveries', '/materials', '/stock-locations', '/terminated-subscriber-recoveries']) {
        await http().get(url).set('Authorization', root).expect(400);
      }
      expect(await get(root, `/serials?tenantId=${tenantB}`)).toEqual([]);
      expect(await get(root, `/serials?tenantId=${tenantA}`)).toHaveLength(3);
      expect(await get(stock, `/serials?tenantId=${tenantB}`)).toHaveLength(3); // ignored for tenant users
      expect((await get(stock, '/serials?serialNo=sn-')).map((s: any) => s.serialNo)).toContain('SN-A'); // search ignores case
      expect(await get(root, '/plans')).toBeDefined(); // non-warehouse reads unchanged
    });

    it('names the serial, reel and creator on movements, deliveries and recoveries', async () => {
      await stockMain();
      const moves = await get(stock, '/stock/movements');
      expect(moves.find((m: any) => m.serialId).serial.serialNo).toMatch(/^SN-/);
      expect(moves.find((m: any) => m.reelId).reel.reelNo).toBe('R-1');
      expect(moves[0].createdBy).toEqual({ firstName: expect.any(String), lastName: expect.any(String) });
      expect((await get(stock, '/deliveries'))[0].createdBy.firstName).toEqual(expect.any(String));
    });
  });
  describe('serial lookup', () => {
    it('matches exactly, by material and location, and reports what is missing in order', async () => {
      await stockMain();
      const r = await post(stock, '/serials/lookup', { serialNos: ['SN-C', 'SN', 'SN-A', 'NOPE'], materialId: modem }).expect(200);
      expect(r.body.found.map((s: any) => s.serialNo).sort()).toEqual(['SN-A', 'SN-C']);
      expect(r.body.missing).toEqual(['SN', 'NOPE']);
      expect((await post(stock, '/serials/lookup', { serialNos: ['SN-A'], locationId: crewLoc }).expect(200)).body.missing).toEqual(['SN-A']);
    });

    it('returns every material holding the same number, and finds MAC clashes', async () => {
      await stockMain();
      const unit2 = (await prisma.material.findFirstOrThrow({ where: { id: modem } })).unitId;
      const box = await id(post(stock, '/materials', { code: 'BOX-1', description: 'Box', unitId: unit2, kind: 'SERIALIZED' }));
      await post(stock, '/deliveries', { locationId: main, deliveryDate: '2026-11-21', items: [{ materialId: box, serials: [{ serialNo: 'SN-A' }] }] }).expect(201);
      expect((await post(stock, '/serials/lookup', { serialNos: ['SN-A'] }).expect(200)).body.found).toHaveLength(2);
      expect((await post(stock, '/serials/lookup', { macAddresses: ['AA:01'] }).expect(200)).body.found[0].serialNo).toBe('SN-A');
    });

    it('stays in the tenant and needs warehouse read', async () => {
      await stockMain();
      expect((await post(adminB, '/serials/lookup', { serialNos: ['SN-A'] }).expect(200)).body.missing).toEqual(['SN-A']);
      await post(stock, '/serials/lookup', {}).expect(400);
    });

    it('allows more scans per minute than the global limit', async () => {
      const scanner = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'INVENTORY_STAFF' }));
      for (let i = 0; i < 130; i++) await post(scanner, '/serials/lookup', { serialNos: [`SN-${i}`] }).expect(200);
    });
  });

  describe('usage list', () => {
    async function encoded() {
      await stockCrew();
      const jo = await resolvedJo();
      await resolve(jo);
      await post(dispatcher, `/job-orders/${jo}/usage`, { items: [
        { materialId: modem, serialId: await serialId('SN-A') },
        { materialId: cable, reelId: await reelId(), meters: 30 },
        { materialId: connector, quantity: 5 },
      ] }).expect(201);
      return jo;
    }

    it('lists usages newest first with job order, customer, crew, people and lines', async () => {
      const jo = await encoded();
      const [u] = await get(stock, '/usages');
      expect(u.jobOrder).toMatchObject({ id: jo, customer: { firstName: 'Wa', lastName: 'Rehouse' } });
      expect(u.location.name).toBe('Crew 1 van');
      expect(u.createdBy.firstName).toEqual(expect.any(String));
      expect(u.lines.map((l: any) => [l.material.code, l.quantity, l.serial?.serialNo ?? l.reel?.reelNo ?? null]).sort())
        .toEqual([['DROP-1', -30, 'R-1'], ['FC-1', -5, null], ['ONU-1', -1, 'SN-A']].sort());
    });

    it('filters by material (whole row kept), crew and q (JO number or serial, any case)', async () => {
      const jo = await encoded();
      const joNumber = (await prisma.jobOrder.findUniqueOrThrow({ where: { id: jo } })).joNumber;
      expect((await get(stock, `/usages?materialId=${connector}`))[0].lines).toHaveLength(3);
      expect(await get(stock, `/usages?locationId=${main}`)).toEqual([]);
      expect(await get(stock, `/usages?q=sn-a`)).toHaveLength(1);
      expect(await get(stock, `/usages?q=${joNumber.toLowerCase().slice(0, 8)}`)).toHaveLength(1);
      expect(await get(stock, `/usages?q=NOPE`)).toEqual([]);
    });

    it('hides reversed usages by default; lines exclude reversal movements', async () => {
      const jo = await encoded();
      await post(dispatcher, `/job-orders/${jo}/usage/reverse`, { reason: 'Wrong materials' }).expect(200);
      expect(await get(stock, '/usages')).toEqual([]);
      const [u] = await get(stock, '/usages?includeReversed=true');
      expect(u.reversedAt).not.toBeNull();
      expect(u.reversedBy.firstName).toEqual(expect.any(String));
      expect(u.lines).toHaveLength(3);
    });

    it('from/to use the tenant timezone', async () => {
      await encoded();
      // Asia/Manila is UTC+8: 23:30 UTC on Nov 23 is Nov 24 local.
      await prisma.usage.updateMany({ data: { createdAt: new Date('2026-11-23T23:30:00Z') } });
      await prisma.tenant.updateMany({ data: { timezone: 'Asia/Manila' } });
      expect(await get(stock, '/usages?from=2026-11-24&to=2026-11-24')).toHaveLength(1);
      expect(await get(stock, '/usages?from=2026-11-23&to=2026-11-23')).toEqual([]);
      // Exact boundary: 16:00Z is Nov 24 00:00 in Manila.
      await prisma.usage.updateMany({ data: { createdAt: new Date('2026-11-23T16:00:00Z') } });
      expect(await get(stock, '/usages?from=2026-11-24&to=2026-11-24')).toHaveLength(1);
      expect(await get(stock, '/usages?from=2026-11-23&to=2026-11-23')).toEqual([]);
    });

    it('undo needs a reason and keeps it on the usage', async () => {
      const jo = await encoded();
      await post(dispatcher, `/job-orders/${jo}/usage/reverse`, {}).expect(400);
      await post(dispatcher, `/job-orders/${jo}/usage/reverse`, { reason: '   ' }).expect(400);
      await post(viewer, `/job-orders/${jo}/usage/reverse`, { reason: 'x' }).expect(403);
      await post(stock, `/job-orders/${jo}/usage/reverse`, { reason: ' Wrong job order ' }).expect(200);
      const [u] = await get(stock, '/usages?includeReversed=true');
      expect(u.reversalReason).toBe('Wrong job order');
      expect(await balance(connector, crewLoc)).toBe(40);
    });

    it('shows a replaced unit as a zero pull-out line, findable by serial, newest usage first', async () => {
      await stockCrew();
      const jo1 = await resolvedJo();
      await resolve(jo1);
      await post(dispatcher, `/job-orders/${jo1}/usage`, { items: [{ materialId: modem, serialId: await serialId('SN-A') }] }).expect(201);
      const jo2 = await resolvedJo();
      await resolve(jo2);
      const swap = { materialId: modem, serialId: await serialId('SN-B'), oldSerialId: await serialId('SN-A') };
      await post(dispatcher, `/job-orders/${jo2}/usage`, { items: [swap] }).expect(201);

      const rows = await get(stock, '/usages');
      expect(rows.map((r: any) => r.jobOrder.id)).toEqual([jo2, jo1]);
      expect(rows[0].lines).toContainEqual(expect.objectContaining({ type: 'PULL_OUT', quantity: 0, serial: { serialNo: 'SN-A' } }));
      expect((await get(stock, '/usages?q=sn-a')).map((r: any) => r.jobOrder.id)).toContain(jo2);
    });

    it('refuses an undo aimed at a usage that is no longer the live one', async () => {
      const jo = await encoded();
      const [first] = await get(stock, '/usages');
      await post(stock, `/job-orders/${jo}/usage/reverse`, { reason: 'Wrong materials', usageId: first.id }).expect(200);
      await post(dispatcher, `/job-orders/${jo}/usage`, { items: [{ materialId: connector, quantity: 5 }] }).expect(201);
      await post(stock, `/job-orders/${jo}/usage/reverse`, { reason: 'Stale screen', usageId: first.id }).expect(409);
      const live = await get(stock, '/usages');
      expect(live).toHaveLength(1);
      expect(live[0]).toMatchObject({ reversedAt: null });
      expect(live[0].id).not.toBe(first.id);
    });

    it('stays in the tenant, needs USAGE read, and a super admin names the tenant', async () => {
      await encoded();
      expect(await get(adminB, '/usages')).toEqual([]);
      await http().get('/usages').set('Authorization', root).expect(400);
      expect(await get(root, `/usages?tenantId=${tenantA}`)).toHaveLength(1);
      const agent = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_AGENT' }));
      await http().get('/usages').set('Authorization', agent).expect(403);
    });
  });

  describe('transfer history', () => {
    it('lists transfers newest first and opens one with its lines', async () => {
      await stockCrew();
      const second = await id(post(stock, '/transfers', { fromLocationId: crewLoc, toLocationId: main, remarks: 'Return', items: [{ materialId: connector, quantity: 5 }] }));
      const list = await get(stock, '/transfers');
      expect(list.map((t: any) => t.remarks)).toEqual(['Return', 'Issue to crew']);
      expect(list[0]).toMatchObject({ fromLocation: { name: 'Crew 1 van' }, toLocation: { name: 'Main' }, createdBy: { firstName: 'Test' } });
      const detail = await get(viewer, `/transfers/${list[1].id}`);
      expect(detail.lines).toHaveLength(4); // SN-A, SN-B, R-1, connectors: each once, not in and out
      expect(detail.lines.map((l: any) => l.quantity).sort((a: number, b: number) => a - b)).toEqual([1, 1, 40, 2000]);
      expect(detail.lines.find((l: any) => l.serial?.serialNo === 'SN-A').serial.macAddress).toBe('AA:01');
      expect(detail.lines.find((l: any) => l.reel).reel.reelNo).toBe('R-1');
      expect((await get(stock, `/transfers/${second}`)).lines).toHaveLength(1);
    });

    it('filters by location, by tenant-local day, and pages by cursor', async () => {
      await stockCrew();
      const back = await id(post(stock, '/transfers', { fromLocationId: crewLoc, toLocationId: main, remarks: 'Return', items: [{ materialId: connector, quantity: 5 }] }));
      const out = (await get(stock, `/transfers?fromLocationId=${main}`)).map((t: any) => t.remarks);
      expect(out).toEqual(['Issue to crew']);
      expect((await get(stock, `/transfers?toLocationId=${main}`)).map((t: any) => t.remarks)).toEqual(['Return']);
      expect(await get(stock, `/transfers?fromLocationId=${main}&toLocationId=${main}`)).toEqual([]);

      // Asia/Manila is UTC+8: 17:00 UTC on Nov 30 is Dec 1 local.
      await prisma.tenant.updateMany({ data: { timezone: 'Asia/Manila' } });
      await prisma.transfer.update({ where: { id: back }, data: { createdAt: new Date('2026-11-30T17:00:00Z') } });
      expect((await get(stock, '/transfers?from=2026-12-01&to=2026-12-01')).map((t: any) => t.id)).toContain(back);
      expect((await get(stock, '/transfers?from=2026-11-30&to=2026-11-30')).map((t: any) => t.id)).not.toContain(back);

      const [first] = await get(stock, '/transfers?limit=1');
      const page2 = await get(stock, `/transfers?limit=1&after=${first.id}`);
      expect(page2).toHaveLength(1);
      expect([first.remarks, page2[0].remarks]).toEqual(['Return', 'Issue to crew']);
      expect(await get(stock, `/transfers?limit=1&after=${page2[0].id}`)).toEqual([]);
    });

    it('requires warehouse read, stays in the tenant, and shows no rolled-back transfer', async () => {
      await stockCrew();
      const agent = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_AGENT' }));
      await http().get('/transfers').expect(401);
      await http().get('/transfers').set('Authorization', agent).expect(403);
      expect(await get(adminB, '/transfers')).toEqual([]);
      const t = (await get(stock, '/transfers'))[0].id;
      await http().get(`/transfers/${t}`).set('Authorization', adminB).expect(404);
      await http().get('/transfers').set('Authorization', root).expect(400); // super admin must name the tenant
      expect(await get(root, `/transfers?tenantId=${tenantA}`)).toHaveLength(1);
      // A transfer that fails halfway leaves no header row to list.
      await post(stock, '/transfers', { fromLocationId: crewLoc, toLocationId: main, remarks: 'Bad', items: [{ materialId: connector, quantity: 5 }, { materialId: connector, quantity: 500 }] }).expect(409);
      expect(await get(stock, '/transfers')).toHaveLength(1);
    });
  });

  /** Ledger, balance and live units agree for every location of the material (0008, 0015). */
  const ledgerAgrees = async (material: string) => {
    const rows = await prisma.$queryRaw<{ location_id: string; moved: number; bal: number }[]>`
      SELECT b.location_id, coalesce((SELECT sum(quantity) FROM stock_movements m WHERE m.material_id = b.material_id AND m.location_id = b.location_id), 0)::int AS moved, b.quantity AS bal
      FROM stock_balances b WHERE b.material_id = ${material}::uuid`;
    for (const r of rows) expect(r.moved).toBe(r.bal);
    const k = (await prisma.material.findUniqueOrThrow({ where: { id: material } })).kind;
    for (const r of rows) {
      if (k === 'SERIALIZED') expect(await prisma.serial.count({ where: { materialId: material, locationId: r.location_id, status: 'GOOD', deletedAt: null } })).toBe(r.bal);
      if (k === 'REEL') expect((await prisma.reel.aggregate({ where: { materialId: material, locationId: r.location_id, deletedAt: null }, _sum: { remainingMeters: true } }))._sum.remainingMeters ?? 0).toBe(r.bal);
    }
  };

  describe('stock corrections', () => {
    const adjust = (auth: string, body: object) => post(auth, '/stock-adjustments', body);
    const patch = (auth: string, serial: string, body: object) => http().patch(`/serials/${serial}`).set('Authorization', auth).send(body);
    const writeOff = (serial: string) => ({ kind: 'SERIAL_WRITE_OFF', serialId: serial, reasonCode: 'LOST', reason: 'Not found at count' });
    const serial = (id: string) => prisma.serial.findUniqueOrThrow({ where: { id } });

    it('writes off a GOOD serial as DEFECTIVE with a reason code', async () => {
      await stockMain();
      const sn = await serialId('SN-B');
      const r = await adjust(stock, writeOff(sn)).expect(201);
      expect(r.body).toMatchObject({ kind: 'SERIAL_WRITE_OFF', reasonCode: 'LOST', quantityDelta: -1, serialId: sn, materialId: modem, locationId: main, reason: 'Not found at count' });
      expect(await serial(sn)).toMatchObject({ status: 'DEFECTIVE', locationId: main });
      expect(await balance(modem, main)).toBe(2);
      expect(await prisma.stockMovement.findMany({ where: { sourceType: 'ADJUSTMENT' }, select: { type: true, quantity: true, serialId: true, sourceId: true } }))
        .toEqual([{ type: 'ADJUSTMENT', quantity: -1, serialId: sn, sourceId: r.body.id }]);
      await adjust(stock, writeOff(sn)).expect(409);
      const c = await serialId('SN-C');
      await adjust(stock, { ...writeOff(c), reasonCode: undefined }).expect(400);
      await adjust(stock, { ...writeOff(c), quantityDelta: -1 }).expect(400);
      await adjust(stock, { ...writeOff(c), reasonCode: 'STOLEN' }).expect(400);
      expect(await prisma.stockAdjustment.count()).toBe(1);
      await ledgerAgrees(modem);

      const a = await serialId('SN-A');
      await prisma.serial.update({ where: { id: a }, data: { status: 'INSTALLED', locationId: null } });
      await adjust(stock, writeOff(a)).expect(409);
      expect(await prisma.stockAdjustment.count()).toBe(1);
    });

    it('restores a written-off serial to GOOD with a reason, as a new document', async () => {
      await stockMain();
      const sn = await serialId('SN-B');
      const restore = (serial: string, extra: object = {}) => ({ kind: 'SERIAL_RESTORE', serialId: serial, reason: 'Found behind the rack', ...extra });
      await adjust(stock, restore(sn)).expect(409); // still GOOD: nothing to restore
      const swapped = await serialId('SN-C'); // DEFECTIVE without a write-off, like a swapped-out unit
      await prisma.serial.update({ where: { id: swapped }, data: { status: 'DEFECTIVE' } });
      await adjust(stock, restore(swapped)).expect(409);
      await prisma.serial.update({ where: { id: swapped }, data: { status: 'GOOD' } });
      await adjust(stock, writeOff(sn)).expect(201);
      await adjust(stock, restore(sn, { reason: undefined })).expect(400);
      await adjust(stock, restore(sn, { reasonCode: 'LOST' })).expect(400);
      await adjust(viewer, restore(sn)).expect(403);
      await adjust(adminB, restore(sn)).expect(404);
      expect(await balance(modem, main)).toBe(2);

      const r = await adjust(stock, restore(sn)).expect(201);
      expect(r.body).toMatchObject({ kind: 'SERIAL_RESTORE', quantityDelta: 1, serialId: sn, materialId: modem, locationId: main, reason: 'Found behind the rack' });
      expect(await serial(sn)).toMatchObject({ status: 'GOOD', locationId: main, deletedAt: null });
      expect(await balance(modem, main)).toBe(3);
      expect(await prisma.stockAdjustment.count({ where: { serialId: sn } })).toBe(2); // the write-off stays
      await adjust(stock, restore(sn)).expect(409);
      await ledgerAgrees(modem);
      await adjust(stock, writeOff(sn)).expect(201); // can be written off again
    });

    it('lets one of two simultaneous restores win and the other get 409', async () => {
      await stockMain();
      const sn = await serialId('SN-B');
      await adjust(stock, writeOff(sn)).expect(201);
      const body = { kind: 'SERIAL_RESTORE', serialId: sn, reason: 'Found' };
      const results = await Promise.all([adjust(stock, body), adjust(stock, body)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await balance(modem, main)).toBe(3);
      await ledgerAgrees(modem);
    });

    it('enters a found serial as GOOD stock and names the clashing field', async () => {
      await stockMain();
      const found = { kind: 'SERIAL_FOUND', materialId: modem, locationId: main, serialNo: 'SN-NEW', macAddress: 'BB:01', reason: 'Found in van' };
      const r = await adjust(stock, found).expect(201);
      const created = await prisma.serial.findFirstOrThrow({ where: { serialNo: 'SN-NEW' } });
      expect(created).toMatchObject({ status: 'GOOD', locationId: main, materialId: modem, macAddress: 'BB:01' });
      expect(r.body).toMatchObject({ kind: 'SERIAL_FOUND', quantityDelta: 1, serialId: created.id, materialId: modem, locationId: main, reasonCode: null });
      expect(await balance(modem, main)).toBe(4);
      await ledgerAgrees(modem);

      expect((await adjust(stock, { ...found, serialNo: 'sn-a', macAddress: undefined }).expect(409)).body.message).toMatch(/serial number/i);
      expect((await adjust(stock, { ...found, serialNo: 'SN-NEW2', macAddress: 'aa:01' }).expect(409)).body.message).toMatch(/MAC/i);
      await adjust(stock, { ...found, serialNo: 'SN-NEW3', materialId: connector }).expect(400);
      const foreign = await id(post(adminB, '/stock-locations', { name: 'B warehouse', type: 'WAREHOUSE' }));
      await adjust(stock, { ...found, serialNo: 'SN-NEW4', locationId: foreign }).expect(400);
      const closed = await id(post(stock, '/stock-locations', { name: 'Closed', type: 'OTHER', isActive: false }));
      await adjust(stock, { ...found, serialNo: 'SN-NEW5', locationId: closed }).expect(400);
      await adjust(stock, { ...found, serialNo: 'SN-NEW6', serialId: created.id }).expect(400);
      await adjust(stock, { ...found, serialNo: undefined }).expect(400);
      expect(await prisma.serial.count({ where: { materialId: modem } })).toBe(4);
      expect(await balance(modem, main)).toBe(4);
      await ledgerAgrees(modem);
    });

    it('sets a reel’s remaining meters against the value the user saw', async () => {
      await stockMain();
      const reel = await reelId();
      const set = (b: object) => adjust(stock, { kind: 'REEL_SET', reelId: reel, reason: 'Measured', ...b });
      const r = await set({ meters: 1500, expectedMeters: 2000 }).expect(201);
      expect(r.body).toMatchObject({ kind: 'REEL_SET', quantityDelta: -500, reelId: reel, materialId: cable, locationId: main });
      expect((await prisma.reel.findUniqueOrThrow({ where: { id: reel } })).remainingMeters).toBe(1500);
      expect(await prisma.stockMovement.findMany({ where: { sourceType: 'ADJUSTMENT' }, select: { type: true, quantity: true, reelId: true } }))
        .toEqual([{ type: 'ADJUSTMENT', quantity: -500, reelId: reel }]);
      expect(await balance(cable, main)).toBe(1500);
      await set({ meters: 2001, expectedMeters: 1500 }).expect(400);
      await set({ meters: 1500, expectedMeters: 1500 }).expect(400);
      await set({ meters: 1000, expectedMeters: 2000 }).expect(409);
      await set({ meters: 1000 }).expect(400);
      await set({ meters: 1000, expectedMeters: 1500, materialId: cable }).expect(400);
      expect(await balance(cable, main)).toBe(1500);
      await set({ meters: 1800, expectedMeters: 1500 }).expect(201);
      expect(await balance(cable, main)).toBe(1800);
      await ledgerAgrees(cable);
    });

    it('refuses to undo a usage with a 409 when a reel set since would exceed its length', async () => {
      await stockCrew();
      const jo = await resolvedJo();
      await resolve(jo);
      const reel = await reelId();
      await post(dispatcher, `/job-orders/${jo}/usage`, { items: [{ materialId: cable, reelId: reel, meters: 30 }] }).expect(201);
      await adjust(stock, { kind: 'REEL_SET', reelId: reel, meters: 2000, expectedMeters: 1970, reason: 'Re-measured' }).expect(201);
      const r = await post(dispatcher, `/job-orders/${jo}/usage/reverse`, { reason: 'Wrong materials' }).expect(409);
      expect(r.body.message).toMatch(/has 2000 of 2000 m.*set it to at most 1970 m first/);
      expect((await prisma.usage.findFirstOrThrow({ where: { jobOrderId: jo } })).reversedAt).toBeNull();
      expect(await balance(cable, crewLoc)).toBe(2000);
      expect((await prisma.reel.findUniqueOrThrow({ where: { id: reel } })).remainingMeters).toBe(2000);
      await ledgerAgrees(cable);

      // Following the message: set it down, then the undo goes through.
      await adjust(stock, { kind: 'REEL_SET', reelId: reel, meters: 1970, expectedMeters: 2000, reason: 'Back' }).expect(201);
      await post(dispatcher, `/job-orders/${jo}/usage/reverse`, { reason: 'Wrong materials' }).expect(200);
      expect(await balance(cable, crewLoc)).toBe(2000);
      await ledgerAgrees(cable);
    });

    it('trims MACs on delivery intake and stores a blank one as none', async () => {
      await post(stock, '/deliveries', {
        locationId: main, deliveryDate: '2026-11-21', mrfNumber: 'MRF-T',
        items: [{ materialId: modem, serials: [{ serialNo: 'T-1', macAddress: '' }, { serialNo: 'T-2', macAddress: ' ' }, { serialNo: 'T-3', macAddress: ' EE:05 ' }] }],
      }).expect(201);
      const mac = async (no: string) => (await prisma.serial.findFirstOrThrow({ where: { serialNo: no } })).macAddress;
      expect([await mac('T-1'), await mac('T-2'), await mac('T-3')]).toEqual([null, null, 'EE:05']);
    });

    it('stores a trimmed MAC and treats a blank one as none', async () => {
      await stockMain();
      const found = { kind: 'SERIAL_FOUND', materialId: modem, locationId: main, reason: 'Found' };
      await adjust(stock, { ...found, serialNo: 'SN-M1', macAddress: '' }).expect(201);
      await adjust(stock, { ...found, serialNo: 'SN-M2', macAddress: '   ' }).expect(201);
      await adjust(stock, { ...found, serialNo: 'SN-M3', macAddress: '  CC:03  ' }).expect(201);
      const mac = async (no: string) => (await prisma.serial.findFirstOrThrow({ where: { serialNo: no } })).macAddress;
      expect([await mac('SN-M1'), await mac('SN-M2'), await mac('SN-M3')]).toEqual([null, null, 'CC:03']);
      await patch(stock, await serialId('SN-A'), { macAddress: '  ', reason: 'Clear' }).expect(200);
      expect(await mac('SN-A')).toBeNull();
      await patch(stock, await serialId('SN-B'), { macAddress: ' DD:04 ', reason: 'Fix' }).expect(200);
      expect(await mac('SN-B')).toBe('DD:04');
      await patch(stock, await serialId('SN-B'), { macAddress: '', reason: 'Clear' }).expect(200);
      expect(await mac('SN-B')).toBeNull();
    });

    it('keeps COUNT as the default and refuses fields of another kind', async () => {
      await stockMain();
      await adjust(stock, { kind: 'COUNT', materialId: connector, locationId: main, quantityDelta: 2, reason: 'Count' }).expect(201);
      await adjust(stock, { materialId: connector, locationId: main, quantityDelta: -1, reason: 'Count' }).expect(201);
      await adjust(stock, { materialId: connector, locationId: main, quantityDelta: 1, serialId: await serialId('SN-A'), reason: 'Count' }).expect(400);
      await adjust(stock, { materialId: connector, locationId: main, reason: 'Count' }).expect(400);
      await adjust(stock, { kind: 'NOPE', materialId: connector, locationId: main, quantityDelta: 1, reason: 'Count' }).expect(400);
      expect(await balance(connector, main)).toBe(51);
      expect((await prisma.stockAdjustment.findMany()).map((a) => a.kind)).toEqual(['COUNT', 'COUNT']);
      await ledgerAgrees(connector);
    });

    it('needs warehouse update and stays in the tenant', async () => {
      await stockMain();
      const sn = await serialId('SN-B');
      const reel = await reelId();
      for (const auth of [dispatcher, viewer]) {
        await adjust(auth, writeOff(sn)).expect(403);
        await patch(auth, sn, { macAddress: 'CC:01', reason: 'Typo' }).expect(403);
      }
      await adjust(adminB, writeOff(sn)).expect(404);
      await adjust(adminB, { kind: 'REEL_SET', reelId: reel, meters: 10, expectedMeters: 2000, reason: 'x' }).expect(404);
      await patch(adminB, sn, { macAddress: 'CC:01', reason: 'Typo' }).expect(404);
      await http().post('/stock-adjustments').send(writeOff(sn)).expect(401);
      await http().patch(`/serials/${sn}`).send({ macAddress: 'CC:01', reason: 'Typo' }).expect(401);
      expect(await prisma.stockAdjustment.count()).toBe(0);
      expect(await serial(sn)).toMatchObject({ status: 'GOOD', macAddress: null });
      expect((await prisma.reel.findUniqueOrThrow({ where: { id: reel } })).remainingMeters).toBe(2000);
      await ledgerAgrees(modem);
    });

    it('lets one of two concurrent write-offs of a serial win', async () => {
      await stockMain();
      const sn = await serialId('SN-B');
      const results = await Promise.all([adjust(stock, writeOff(sn)), adjust(stock, writeOff(sn))]);
      expect(results.map((r) => r.status).sort((x, y) => x - y)).toEqual([201, 409]);
      expect(await balance(modem, main)).toBe(2);
      expect(await prisma.stockAdjustment.count()).toBe(1);
      await ledgerAgrees(modem);
    });

    it('lets a write-off or a transfer of the same serial win, not both', async () => {
      await stockMain();
      const sn = await serialId('SN-B');
      // Both requests queue behind a held row lock after the write-off has read the serial GOOD at main,
      // so neither can finish first and make the other a legitimate later operation.
      const ready = deferred<void>();
      const release = deferred<void>();
      const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM serials WHERE id = ${sn}::uuid FOR UPDATE`;
        ready.resolve();
        await release.promise;
      }, { timeout: 12_000 });
      const pending: Promise<request.Response>[] = [];
      try {
        await Promise.race([ready.promise, holder]);
        pending.push(adjust(stock, writeOff(sn)).then((r) => r));
        await untilBlocked(prisma);
        pending.push(post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'Race', items: [{ materialId: modem, serialIds: [sn] }] }).then((r) => r));
        await vi.waitFor(async () => {
          const [{ n }] = await prisma.$queryRaw<{ n: number }[]>`
            SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE datname = current_database() AND pid <> pg_backend_pid() AND wait_event_type = 'Lock' AND (query LIKE 'UPDATE%' OR query LIKE 'SELECT%FOR UPDATE%')`;
          expect(n).toBe(2);
        }, { timeout: 3_000 });
      } finally {
        release.resolve();
        await holder;
      }
      const [w, t] = await Promise.all(pending);
      expect([w.status, t.status].filter((s) => s === 201)).toHaveLength(1);
      expect([w.status, t.status].filter((s) => s === 409)).toHaveLength(1);
      expect(await serial(sn)).toMatchObject(w.status === 201 ? { status: 'DEFECTIVE', locationId: main } : { status: 'GOOD', locationId: crewLoc });
      await ledgerAgrees(modem);
    }, 15_000);

    it('lets a reel set or a usage drawing the same reel win, not both', async () => {
      await stockCrew();
      const jo = await resolvedJo();
      await resolve(jo);
      const reel = await reelId();
      const [set, use] = await Promise.all([
        adjust(stock, { kind: 'REEL_SET', reelId: reel, meters: 50, expectedMeters: 2000, reason: 'Measured' }),
        post(dispatcher, `/job-orders/${jo}/usage`, { items: [{ materialId: cable, reelId: reel, meters: 100 }] }),
      ]);
      expect([set.status, use.status].sort((x, y) => x - y)).toEqual([201, 409]);
      expect((await prisma.reel.findUniqueOrThrow({ where: { id: reel } })).remainingMeters).toBe(set.status === 201 ? 50 : 1900);
      await ledgerAgrees(cable);
    });

    it('rolls back a write-off whose movement fails', async () => {
      await stockMain();
      const sn = await serialId('SN-B');
      await prisma.$executeRaw`UPDATE stock_balances SET quantity = 0 WHERE material_id = ${modem}::uuid AND location_id = ${main}::uuid`;
      const movements = await prisma.stockMovement.count();
      await adjust(stock, writeOff(sn)).expect(409);
      expect(await serial(sn)).toMatchObject({ status: 'GOOD', locationId: main });
      expect(await prisma.stockAdjustment.count()).toBe(0);
      expect(await prisma.stockMovement.count()).toBe(movements);
    });

    it('fixes a serial’s MAC and number with a reason, audited, without a movement', async () => {
      await stockMain();
      const a = await serialId('SN-A');
      const movements = await prisma.stockMovement.count();
      const r = await patch(stock, a, { macAddress: 'AA:02', reason: 'Label typo' }).expect(200);
      expect(r.body).toMatchObject({ id: a, serialNo: 'SN-A', macAddress: 'AA:02' });
      expect((await serial(a)).macAddress).toBe('AA:02');
      expect(await prisma.stockMovement.count()).toBe(movements);
      const logs = await prisma.auditLog.findMany({ where: { entity: 'serials' } });
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        action: 'serial.update', entity: 'serials', entityId: a, tenantId: tenantA,
        data: { before: { serialNo: 'SN-A', macAddress: 'AA:01' }, after: { macAddress: 'AA:02' }, reason: 'Label typo' },
      });

      await patch(stock, a, { serialNo: 'SN-A1', reason: 'Label typo' }).expect(200);
      await patch(stock, a, { serialNo: 'sn-a1', reason: 'Case' }).expect(200);
      expect((await serial(a)).serialNo).toBe('sn-a1');
      await patch(stock, a, { macAddress: null, reason: 'No MAC' }).expect(200);
      expect((await serial(a)).macAddress).toBeNull();
      await patch(stock, a, { reason: 'Nothing' }).expect(400);
      await patch(stock, a, {}).expect(400);
      await patch(stock, a, { serialNo: 'SN-A2' }).expect(400);
      await patch(stock, a, { serialNo: 'SN-A2', reason: '   ' }).expect(400);
      await patch(stock, 'not-a-uuid', { serialNo: 'SN-A2', reason: 'x' }).expect(400);

      await patch(stock, await serialId('SN-B'), { macAddress: 'BB:09', reason: 'x' }).expect(200);
      expect((await patch(stock, a, { serialNo: 'sn-b', reason: 'x' }).expect(409)).body.message).toMatch(/serial number/i);
      expect((await patch(stock, a, { macAddress: 'bb:09', reason: 'x' }).expect(409)).body.message).toMatch(/MAC/i);
      expect(await prisma.stockMovement.count()).toBe(movements);
      expect(await prisma.auditLog.count({ where: { entity: 'serials' } })).toBe(5);
      await ledgerAgrees(modem);
    });

    it('refuses a number change while a job order, pull-out or installation holds a copy; MAC stays editable', async () => {
      await stockMain();
      const [a, b, c] = [await serialId('SN-A'), await serialId('SN-B'), await serialId('SN-C')];
      const jo = await id(post(dispatcher, '/job-orders', { type: 'REPAIR', customerId: customer }));
      await prisma.jobOrder.update({ where: { id: jo }, data: { modemSerialId: b } });
      const linked = await patch(stock, b, { serialNo: 'SN-B2', reason: 'x' }).expect(409);
      expect(linked.body.message).toMatch(/job order/i);
      expect(linked.body.message).toMatch(/Correct the serial on that record/);
      await patch(stock, b, { macAddress: 'BB:02', reason: 'x' }).expect(200);

      const jo2 = await id(post(dispatcher, '/job-orders', { type: 'MODEM_PULL_OUT', customerId: customer }));
      const { createdById } = await prisma.jobOrder.findUniqueOrThrow({ where: { id: jo2 } });
      await prisma.modemPullOut.create({ data: { tenantId: tenantA, jobOrderId: jo2, serialId: c, serialNumber: 'SN-C', createdById, updatedById: createdById } });
      await patch(stock, c, { serialNo: 'SN-C2', reason: 'x' }).expect(409);
      await patch(stock, c, { macAddress: 'CC:02', reason: 'x' }).expect(200);

      await prisma.serial.update({ where: { id: a }, data: { status: 'INSTALLED', locationId: null } });
      await patch(stock, a, { serialNo: 'SN-A2', reason: 'x' }).expect(409);
      await patch(stock, a, { macAddress: 'AA:03', reason: 'x' }).expect(200);
      expect([(await serial(a)).serialNo, (await serial(b)).serialNo, (await serial(c)).serialNo]).toEqual(['SN-A', 'SN-B', 'SN-C']);
    });

    it('refuses a fix when the serial changes while the fix waits', async () => {
      await stockMain();
      const a = await serialId('SN-A');
      const ready = deferred<void>();
      const release = deferred<void>();
      const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM serials WHERE id = ${a}::uuid FOR UPDATE`;
        ready.resolve();
        await release.promise;
        await tx.$executeRaw`UPDATE serials SET location_id = NULL, status = 'INSTALLED' WHERE id = ${a}::uuid`;
      }, { timeout: 12_000 });
      let fix: Promise<request.Response> | undefined;
      try {
        await Promise.race([ready.promise, holder]);
        fix = patch(stock, a, { serialNo: 'SN-A9', reason: 'x' }).then((r) => r);
        await untilBlocked(prisma);
      } finally {
        release.resolve();
        await holder;
      }
      expect((await fix!).status).toBe(409);
      expect(await serial(a)).toMatchObject({ serialNo: 'SN-A', status: 'INSTALLED' });
      expect(await prisma.auditLog.count({ where: { entity: 'serials' } })).toBe(0);
    }, 15_000);

    it('gives one serial a number when two fixes race for it', async () => {
      await stockMain();
      const [b, c] = [await serialId('SN-B'), await serialId('SN-C')];
      const results = await Promise.all([patch(stock, b, { serialNo: 'SN-Z', reason: 'x' }), patch(stock, c, { serialNo: 'SN-Z', reason: 'x' })]);
      expect(results.map((r) => r.status).sort((x, y) => x - y)).toEqual([200, 409]);
      expect(await prisma.serial.count({ where: { serialNo: 'SN-Z' } })).toBe(1);
      expect(await prisma.auditLog.count({ where: { entity: 'serials' } })).toBe(1);
    });
  });

  describe('delivery reversal', () => {
    const reverse = (auth: string, delivery: string, reason = 'Wrong PO') => post(auth, `/deliveries/${delivery}/reversal`, { reason });
    const firstDelivery = async () => (await get(stock, '/deliveries'))[0].id as string;
    const deleted = () => prisma.serial.count({ where: { deletedAt: { not: null } } });
    const allAgree = async () => { for (const m of [modem, cable, connector]) await ledgerAgrees(m); };
    /** Holds a row lock on the serial until `release`; `change` runs inside the hold just before it ends. */
    const hold = (serial: string, change?: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
      const ready = deferred<void>();
      const release = deferred<void>();
      const done = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM serials WHERE id = ${serial}::uuid FOR UPDATE`;
        ready.resolve();
        await release.promise;
        await change?.(tx);
      }, { timeout: 12_000 });
      return { ready: Promise.race([ready.promise, done]), release: async () => { release.resolve(); await done; } };
    };

    it('posts negative DELIVERY_REVERSAL lines, soft-deletes the units and keeps the delivery', async () => {
      await stockMain();
      const d = await firstDelivery();
      const lines = await prisma.stockMovement.findMany({ where: { sourceId: d }, orderBy: { id: 'asc' } });
      await post(stock, `/deliveries/${d}/reversal`, { reason: '   ' }).expect(400);
      await post(stock, `/deliveries/${d}/reversal`, {}).expect(400);

      const r = await reverse(stock, d).expect(201);
      expect(r.body).toMatchObject({ deliveryId: d, reason: 'Wrong PO', tenantId: tenantA });
      expect([await balance(modem, main), await balance(cable, main), await balance(connector, main)]).toEqual([0, 0, 0]);
      const serials = await prisma.serial.findMany();
      expect(serials).toHaveLength(3);
      expect(serials.every((s) => s.deletedAt && s.status === 'GOOD' && s.locationId === main)).toBe(true);
      expect((await prisma.reel.findFirstOrThrow()).deletedAt).not.toBeNull();
      const undone = await prisma.stockMovement.findMany({ where: { type: 'DELIVERY_REVERSAL' }, orderBy: { id: 'asc' } });
      const shape = (m: (typeof lines)[number]) => [m.materialId, m.locationId, m.serialId, m.reelId, m.sourceType, m.sourceId];
      expect(undone.map(shape)).toEqual(lines.map(shape));
      expect(undone.map((m) => m.quantity)).toEqual(lines.map((m) => -m.quantity));

      expect(await get(stock, '/serials')).toEqual([]);
      expect(await get(stock, '/reels')).toEqual([]);
      expect(await get(stock, `/stock/movements?sourceId=${d}`)).toHaveLength(10);
      const sheet = await get(stock, `/deliveries/${d}`);
      expect(sheet.reversal).toMatchObject({ reason: 'Wrong PO', createdAt: expect.any(String), createdBy: { firstName: 'Test', lastName: 'User' } });
      expect(sheet.movements.map((m: { id: string; type: string }) => [m.id, m.type])).toEqual(lines.map((m) => [m.id, 'DELIVERY']));
      expect((await get(stock, '/deliveries'))[0].reversal).toEqual({ id: r.body.id });
      expect(await prisma.auditLog.findMany({ where: { action: 'delivery.reverse' } })).toMatchObject([
        { entity: 'deliveries', entityId: d, tenantId: tenantA, data: { reason: 'Wrong PO', lines: 5 } },
      ]);

      expect((await reverse(stock, d).expect(409)).body.message).toMatch(/already reversed/);
      expect(await prisma.deliveryReversal.count()).toBe(1);
      expect(await prisma.stockMovement.count({ where: { type: 'DELIVERY_REVERSAL' } })).toBe(5);
      await allAgree();
    });

    it('lets the same numbers be delivered again, and the live keys still hold', async () => {
      await stockMain();
      await reverse(stock, await firstDelivery()).expect(201);
      const again = (items: object[]) => post(stock, '/deliveries', { locationId: main, deliveryDate: '2026-11-22', items });
      await again([{ materialId: modem, serials: [{ serialNo: 'SN-A', macAddress: 'AA:01' }] }, { materialId: cable, reels: [{ reelNo: 'R-1' }] }]).expect(201);
      expect([await balance(modem, main), await balance(cable, main)]).toEqual([1, 2000]);
      expect(await prisma.serial.count({ where: { serialNo: 'SN-A' } })).toBe(2);

      await again([{ materialId: modem, serials: [{ serialNo: 'sn-a' }] }]).expect(409);
      await again([{ materialId: modem, serials: [{ serialNo: 'SN-Q', macAddress: 'aa:01' }] }]).expect(409);
      await again([{ materialId: cable, reels: [{ reelNo: 'r-1' }] }]).expect(409);
      expect(await prisma.delivery.count()).toBe(2);
      expect(await prisma.serial.count({ where: { deletedAt: null } })).toBe(1);
      await allAgree();
    });

    it('refuses the whole reversal and names every line that cannot be undone', async () => {
      await stockMain();
      const d = await firstDelivery();
      const [a, b, c] = [await serialId('SN-A'), await serialId('SN-B'), await serialId('SN-C')];
      const move = (items: object[], from = main, to = crewLoc) => post(stock, '/transfers', { fromLocationId: from, toLocationId: to, remarks: 'x', items }).expect(201);
      await move([{ materialId: modem, serialIds: [a] }, { materialId: connector, quantity: 40 }]);
      await move([{ materialId: modem, serialIds: [b] }]);
      await move([{ materialId: modem, serialIds: [b] }], crewLoc, main);
      const lines = await prisma.stockMovement.findMany({ where: { sourceId: d, type: 'DELIVERY' } });
      const line = (p: (m: (typeof lines)[number]) => boolean) => lines.find(p)!.id;
      const movements = await prisma.stockMovement.count();
      const balances = () => prisma.stockBalance.findMany({ orderBy: [{ materialId: 'asc' }, { locationId: 'asc' }] });
      const before = await balances();

      const r = await reverse(stock, d).expect(409);
      expect(r.body.message).toBe('3 line(s) cannot be undone');
      expect(r.body.blocking).toHaveLength(3);
      expect(r.body.blocking).toEqual(expect.arrayContaining([
        { movementId: line((m) => m.serialId === a), materialCode: 'ONU-1', value: 'SN-A', reason: 'MOVED' },
        { movementId: line((m) => m.serialId === b), materialCode: 'ONU-1', value: 'SN-B', reason: 'HAS_OTHER_MOVEMENTS' },
        { movementId: line((m) => m.materialId === connector), materialCode: 'FC-1', reason: 'BULK_SHORT' },
      ]));
      expect(await prisma.stockMovement.count()).toBe(movements);
      expect(await deleted()).toBe(0);
      expect(await prisma.reel.count({ where: { deletedAt: { not: null } } })).toBe(0);
      expect(await prisma.deliveryReversal.count()).toBe(0);
      expect(await prisma.auditLog.count({ where: { action: 'delivery.reverse' } })).toBe(0);
      expect(await balances()).toEqual(before);
      expect(await prisma.serial.findUniqueOrThrow({ where: { id: c } })).toMatchObject({ status: 'GOOD', locationId: main, deletedAt: null });
      await allAgree();
    });

    it('names a used reel and a serial that is not GOOD', async () => {
      await stockCrew();
      const d = await firstDelivery();
      const jo = await resolvedJo();
      await resolve(jo);
      await post(dispatcher, `/job-orders/${jo}/usage`, { items: [{ materialId: cable, reelId: await reelId(), meters: 100 }] }).expect(201);
      await post(stock, '/stock-adjustments', { kind: 'SERIAL_WRITE_OFF', serialId: await serialId('SN-C'), reasonCode: 'DAMAGED', reason: 'Broken' }).expect(201);
      const r = await reverse(stock, d).expect(409);
      expect(Object.fromEntries(r.body.blocking.map((x: { value?: string; materialCode: string; reason: string }) => [x.value ?? x.materialCode, x.reason]))).toEqual({
        'SN-A': 'MOVED', 'SN-B': 'MOVED', 'SN-C': 'SERIAL_NOT_GOOD', 'R-1': 'REEL_USED', 'FC-1': 'BULK_SHORT',
      });
      expect(await prisma.deliveryReversal.count()).toBe(0);
      expect(await deleted()).toBe(0);
    });

    it('hides a reversed serial or reel from every write and lookup', async () => {
      await stockMain();
      const [a, reel] = [await serialId('SN-A'), await reelId()];
      await reverse(stock, await firstDelivery()).expect(201);
      const transfer = (item: object) => post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'x', items: [item] }).expect(409);
      expect((await transfer({ materialId: modem, serialNos: ['SN-A'] })).body.invalid).toEqual([{ value: 'SN-A', reason: 'NOT_FOUND' }]);
      expect((await transfer({ materialId: modem, serialIds: [a] })).body.invalid).toEqual([{ value: a, reason: 'NOT_FOUND' }]);
      expect((await transfer({ materialId: cable, reelNos: ['R-1'] })).body.invalid).toEqual([{ value: 'R-1', reason: 'NOT_FOUND' }]);
      expect((await transfer({ materialId: cable, reelIds: [reel] })).body.invalid).toEqual([{ value: reel, reason: 'NOT_FOUND' }]);
      expect((await post(stock, '/serials/lookup', { serialNos: ['SN-A'], macAddresses: ['AA:01'] }).expect(200)).body).toEqual({ found: [], missing: ['SN-A'] });

      const jo = await resolvedJo();
      await resolve(jo);
      await post(dispatcher, `/job-orders/${jo}/usage`, { locationId: main, items: [{ materialId: modem, serialId: a }] }).expect(409);
      await post(dispatcher, `/job-orders/${jo}/usage`, { locationId: main, items: [{ materialId: cable, reelId: reel, meters: 10 }] }).expect(409);
      expect(await prisma.usage.count()).toBe(0);

      await http().patch(`/serials/${a}`).set('Authorization', stock).send({ macAddress: 'AA:09', reason: 'x' }).expect(404);
      await post(stock, '/stock-adjustments', { kind: 'SERIAL_WRITE_OFF', serialId: a, reasonCode: 'LOST', reason: 'x' }).expect(404);
      await post(stock, '/stock-adjustments', { kind: 'REEL_SET', reelId: reel, meters: 10, expectedMeters: 2000, reason: 'x' }).expect(404);
      await post(stock, '/stock-adjustments', { kind: 'SERIAL_FOUND', materialId: modem, locationId: main, serialNo: 'SN-A', macAddress: 'AA:01', reason: 'Found' }).expect(201);
      expect(await prisma.serial.findMany({ where: { serialNo: 'SN-A' }, select: { deletedAt: true } })).toHaveLength(2);
      expect(await prisma.serial.findUniqueOrThrow({ where: { id: a } })).toMatchObject({ status: 'GOOD', locationId: main, macAddress: 'AA:01' });
      await allAgree();
    });

    it('needs warehouse update and stays in the tenant; a super admin reverses by id', async () => {
      await stockMain();
      const d = await firstDelivery();
      for (const auth of [viewer, dispatcher]) await reverse(auth, d).expect(403);
      await http().post(`/deliveries/${d}/reversal`).send({ reason: 'x' }).expect(401);
      await reverse(adminB, d).expect(404);
      await reverse(stock, 'not-a-uuid').expect(400);
      expect(await prisma.deliveryReversal.count()).toBe(0);
      expect(await deleted()).toBe(0);
      expect([await balance(modem, main), await balance(cable, main), await balance(connector, main)]).toEqual([3, 2000, 50]);

      expect((await reverse(root, d).expect(201)).body).toMatchObject({ tenantId: tenantA, deliveryId: d });
      expect(await deleted()).toBe(3);
      await allAgree();
    });

    it('lets one of two concurrent reversals win', async () => {
      await stockMain();
      const d = await firstDelivery();
      const results = await Promise.all([reverse(stock, d), reverse(stock, d)]);
      expect(results.map((r) => r.status).sort((x, y) => x - y)).toEqual([201, 409]);
      expect([await balance(modem, main), await balance(cable, main), await balance(connector, main)]).toEqual([0, 0, 0]);
      expect(await prisma.stockMovement.count({ where: { type: 'DELIVERY_REVERSAL' } })).toBe(5);
      expect(await prisma.deliveryReversal.count()).toBe(1);
      await allAgree();
    });

    it('lets a reversal or a transfer of the same serial win, not both', async () => {
      await stockMain();
      const d = await firstDelivery();
      const a = await serialId('SN-A');
      // Both requests queue behind a held row lock, so neither can finish first and make the other a later operation.
      const h = hold(a);
      const pending: Promise<request.Response>[] = [];
      try {
        await h.ready;
        pending.push(reverse(stock, d).then((r) => r));
        await untilBlocked(prisma);
        pending.push(post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'Race', items: [{ materialId: modem, serialIds: [a] }] }).then((r) => r));
        await vi.waitFor(async () => {
          const [{ n }] = await prisma.$queryRaw<{ n: number }[]>`
            SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE datname = current_database() AND pid <> pg_backend_pid() AND wait_event_type = 'Lock' AND (query LIKE 'UPDATE%' OR query LIKE 'SELECT%FOR UPDATE%')`;
          expect(n).toBe(2);
        }, { timeout: 3_000 });
      } finally {
        await h.release();
      }
      const [rev, t] = await Promise.all(pending);
      expect([rev.status, t.status].sort((x, y) => x - y)).toEqual([201, 409]);
      if (rev.status === 409) expect(rev.body.blocking).toEqual([expect.objectContaining({ value: 'SN-A', reason: 'MOVED' })]);
      else expect(t.body.invalid).toEqual([{ value: a, reason: 'NOT_FOUND' }]);
      expect(await prisma.serial.count({ where: { deletedAt: { not: null }, locationId: { not: main } } })).toBe(0);
      await allAgree();
    }, 15_000);

    it('waits for a locked serial and classifies what it finds once the lock is released', async () => {
      await stockMain();
      const d = await firstDelivery();
      const a = await serialId('SN-A');
      // The holder breaks SN-A while the reversal waits: the reversal must see it, not the state before the lock.
      let h = hold(a, (tx) => tx.$executeRaw`UPDATE serials SET status = 'DEFECTIVE' WHERE id = ${a}::uuid`);
      let pending: Promise<request.Response> | undefined;
      try {
        await h.ready;
        pending = reverse(stock, d).then((r) => r);
        await untilBlocked(prisma);
      } finally {
        await h.release();
      }
      expect((await pending!).body.blocking).toEqual([expect.objectContaining({ value: 'SN-A', reason: 'SERIAL_NOT_GOOD' })]);
      expect(await deleted()).toBe(0);

      await prisma.serial.update({ where: { id: a }, data: { status: 'GOOD' } });
      h = hold(a);
      try {
        await h.ready;
        pending = reverse(stock, d).then((r) => r);
        await untilBlocked(prisma);
      } finally {
        await h.release();
      }
      expect((await pending).status).toBe(201);
      expect(await deleted()).toBe(3);
      await allAgree();
    }, 20_000);
  });

  describe('warehouse overview', () => {
    const NOV = '/dashboards/warehouse?from=2026-11-01&to=2026-11-30';
    const overview = async (auth: string, url = NOV) => (await get(auth, url)) as {
      from: string; to: string;
      lowStock: { materialId: string; code: string; description: string; kind: string; unit: string; onHand: number; reorderLevel: number | null; state: string }[];
      byLocation: { locationId: string; name: string; type: string; unit: string; quantity: number; materials: number }[];
      usage: { materialId: string; locationId: string; code: string; unit: string; crew: string; used: number }[] | null;
      exceptions: { unreceivedPullOuts: { jobOrderId: string; joNumber: string }[]; swapsMissingProvenance: { usageId: string; jobOrderId: string; joNumber: string; serialNo: string | null }[] } | null;
    };
    const level = (auth: string, material: string, reorderLevel: number | null) => http().patch(`/materials/${material}`).set('Authorization', auth).send({ reorderLevel });
    const low = async () => (await overview(stock)).lowStock.map((r) => [r.code, r.state, r.onHand, r.reorderLevel]);
    const toCrew = async (material: string, items: object) =>
      post(stock, '/transfers', { fromLocationId: main, toLocationId: crewLoc, remarks: 'Issue', items: [{ materialId: material, ...items }] }).expect(201);
    const unitId = async () => (await prisma.unit.findFirstOrThrow({ where: { tenantId: tenantA } })).id;

    it('sets, clears and validates the reorder level within the tenant', async () => {
      await level(stock, connector, 5).expect(200);
      expect((await prisma.material.findUniqueOrThrow({ where: { id: connector } })).reorderLevel).toBe(5);
      expect((await get(stock, '/materials')).find((m: { id: string }) => m.id === connector).reorderLevel).toBe(5);
      await level(stock, connector, null).expect(200);
      expect((await prisma.material.findUniqueOrThrow({ where: { id: connector } })).reorderLevel).toBeNull();
      await level(stock, connector, -1).expect(400);
      await level(stock, connector, 1.5).expect(400);
      await level(stock, connector, 1_000_000_000).expect(400);
      await level(viewer, connector, 5).expect(403);
      await level(adminB, connector, 5).expect(404);
      expect((await prisma.material.findUniqueOrThrow({ where: { id: connector } })).reorderLevel).toBeNull();
      const created = await post(stock, '/materials', { code: 'LVL-1', description: 'With level', unitId: await unitId(), kind: 'BULK', reorderLevel: 3 }).expect(201);
      expect(created.body.reorderLevel).toBe(3);
    });

    it('lists a material at or under its level, counting warehouse locations only', async () => {
      await stockMain();
      await level(stock, connector, 50).expect(200);
      expect((await overview(stock)).lowStock).toEqual([
        { materialId: connector, code: 'FC-1', description: 'Fast connector', kind: 'BULK', unit: 'pc', onHand: 50, reorderLevel: 50, state: 'LOW' },
      ]);
      await level(stock, connector, 49).expect(200);
      expect(await low()).toEqual([]);

      await level(stock, connector, 50).expect(200);
      await toCrew(connector, { quantity: 40 });
      expect(await low()).toEqual([['FC-1', 'LOW', 10, 50]]);
    });

    it('lists a delivered material with nothing left in the warehouses as ZERO, first', async () => {
      await stockMain();
      await level(stock, connector, 50).expect(200);
      await toCrew(connector, { quantity: 40 });
      await toCrew(modem, { serialIds: [await serialId('SN-A'), await serialId('SN-B'), await serialId('SN-C')] });
      await toCrew(cable, { reelIds: [await reelId()] });
      expect(await low()).toEqual([['DROP-1', 'ZERO', 0, null], ['ONU-1', 'ZERO', 0, null], ['FC-1', 'LOW', 10, 50]]);
      await level(stock, modem, 0).expect(200);
      expect(await low()).toEqual([['DROP-1', 'ZERO', 0, null], ['ONU-1', 'ZERO', 0, 0], ['FC-1', 'LOW', 10, 50]]);
    });

    it('compares a reel level with meters, and skips reversed, never-delivered and inactive materials', async () => {
      await stockMain();
      await level(stock, cable, 2000).expect(200);
      expect((await overview(stock)).lowStock).toMatchObject([{ code: 'DROP-1', kind: 'REEL', onHand: 2000, state: 'LOW' }]);
      await level(stock, cable, 1999).expect(200);
      expect(await low()).toEqual([]);

      const unit = await unitId();
      const wrong = await id(post(stock, '/materials', { code: 'WRONG-1', description: 'Wrong PO item', unitId: unit, kind: 'BULK' }));
      await post(stock, '/deliveries', { locationId: main, deliveryDate: '2026-11-22', items: [{ materialId: wrong, quantity: 9 }] }).expect(201);
      const delivery = (await prisma.stockMovement.findFirstOrThrow({ where: { materialId: wrong, type: 'DELIVERY' } })).sourceId;
      expect(await low()).toEqual([]);
      await post(stock, `/deliveries/${delivery}/reversal`, { reason: 'Wrong PO' }).expect(201);
      expect(await low()).toEqual([]);

      await id(post(stock, '/materials', { code: 'NEVER-1', description: 'Never delivered', unitId: unit, kind: 'BULK' }));
      expect(await low()).toEqual([]);
      const shelf = await id(post(stock, '/materials', { code: 'OLD-1', description: 'Retired', unitId: unit, kind: 'BULK', reorderLevel: 5 }));
      expect(await low()).toEqual([['OLD-1', 'LOW', 0, 5]]);
      await prisma.material.update({ where: { id: shelf }, data: { isActive: false } });
      expect(await low()).toEqual([]);
    });

    it('totals live stock per location and unit, leaving out zero balances', async () => {
      await stockCrew();
      const metre = await id(post(stock, '/units', { name: 'm' }));
      const rope = await id(post(stock, '/materials', { code: 'ROPE-1', description: 'Rope', unitId: metre, kind: 'BULK' }));
      await post(stock, '/deliveries', { locationId: main, deliveryDate: '2026-11-22', items: [{ materialId: rope, quantity: 7 }] }).expect(201);
      // Main holds 1 modem, 10 connectors and a zero cable balance; the crew van holds 2 modems, 2000 m of cable, 40 connectors.
      expect((await overview(stock)).byLocation).toEqual([
        { locationId: crewLoc, name: 'Crew 1 van', type: 'CREW', unit: 'm', quantity: 2000, materials: 1 },
        { locationId: crewLoc, name: 'Crew 1 van', type: 'CREW', unit: 'pc', quantity: 42, materials: 2 },
        { locationId: main, name: 'Main', type: 'WAREHOUSE', unit: 'm', quantity: 7, materials: 1 },
        { locationId: main, name: 'Main', type: 'WAREHOUSE', unit: 'pc', quantity: 11, materials: 2 },
      ]);
    });

    it('sums this period’s usage per material and crew, in the tenant’s days', async () => {
      await stockCrew();
      const jo = await resolvedJo();
      await resolve(jo);
      await post(dispatcher, `/job-orders/${jo}/usage`, { items: [
        { materialId: modem, serialId: await serialId('SN-A') }, { materialId: cable, reelId: await reelId(), meters: 100 }, { materialId: connector, quantity: 5 },
      ] }).expect(201);
      expect((await overview(stock)).usage).toEqual([]); // the movements are dated now, outside November

      const at = (iso: string) => prisma.stockMovement.updateMany({ where: { type: 'USAGE' }, data: { createdAt: new Date(iso) } });
      const rows = [
        { materialId: cable, locationId: crewLoc, code: 'DROP-1', unit: 'm', crew: 'Crew 1', used: 100 },
        { materialId: connector, locationId: crewLoc, code: 'FC-1', unit: 'pc', crew: 'Crew 1', used: 5 },
        { materialId: modem, locationId: crewLoc, code: 'ONU-1', unit: 'pc', crew: 'Crew 1', used: 1 },
      ];
      await at('2026-11-15T04:00:00Z');
      expect((await overview(stock)).usage).toEqual(rows);

      // 2026-11-30T17:00Z is 01:00 on 12-01 in Asia/Manila.
      await at('2026-11-30T17:00:00Z');
      expect((await overview(stock)).usage).toEqual([]);
      expect((await overview(stock, '/dashboards/warehouse?from=2026-12-01&to=2026-12-01')).usage).toEqual(rows);
      await at('2026-11-30T15:59:00Z');
      expect((await overview(stock)).usage).toEqual(rows);

      await post(dispatcher, `/job-orders/${jo}/usage/reverse`, { reason: 'Wrong materials' }).expect(200);
      expect((await overview(stock)).usage).toEqual([]);
    });

    it('lists resolved pull-outs with no received unit, until the unit is received', async () => {
      await stockCrew();
      const install = await resolvedJo();
      await resolve(install);
      await post(dispatcher, `/job-orders/${install}/usage`, { items: [{ materialId: modem, serialId: await serialId('SN-A') }] }).expect(201);
      await resolvedJo('MODEM_PULL_OUT'); // still dispatched, not resolved: not an exception
      const mpo = await resolvedJo('MODEM_PULL_OUT');
      await resolve(mpo);
      const joNumber = (await prisma.jobOrder.findUniqueOrThrow({ where: { id: mpo } })).joNumber;
      expect((await overview(stock)).exceptions!.unreceivedPullOuts).toEqual([{ jobOrderId: mpo, joNumber }]);

      await post(dispatcher, `/job-orders/${mpo}/modem-pull-out/receive`, { serialId: await serialId('SN-A'), locationId: main }).expect(200);
      expect((await overview(stock)).exceptions!.unreceivedPullOuts).toEqual([]);
    });

    it('lists a live swap whose pulled-out unit has no recorded installation, not a reversed one', async () => {
      await stockCrew();
      const original = await serialId('SN-A');
      const first = await resolvedJo();
      await resolve(first);
      await post(dispatcher, `/job-orders/${first}/usage`, { items: [{ materialId: modem, serialId: original }] }).expect(201);
      const jo = await resolvedJo();
      await resolve(jo);
      const usage = await id(post(dispatcher, `/job-orders/${jo}/usage`, { items: [{ materialId: modem, serialId: await serialId('SN-B'), oldSerialId: original }] }));
      const exceptions = async () => (await overview(stock)).exceptions!.swapsMissingProvenance;
      expect(await exceptions()).toEqual([]);

      const pullOut = await prisma.stockMovement.findFirstOrThrow({ where: { sourceId: usage, type: 'PULL_OUT' } });
      expect(pullOut.previousCustomerId).not.toBeNull();
      await prisma.stockMovement.update({ where: { id: pullOut.id }, data: { previousCustomerId: null } });
      const joNumber = (await prisma.jobOrder.findUniqueOrThrow({ where: { id: jo } })).joNumber;
      expect(await exceptions()).toEqual([{ usageId: usage, jobOrderId: jo, joNumber, serialNo: 'SN-A' }]);
      await prisma.stockMovement.update({ where: { id: pullOut.id }, data: { previousCustomerId: pullOut.previousCustomerId, serialId: null } });
      expect(await exceptions()).toEqual([{ usageId: usage, jobOrderId: jo, joNumber, serialNo: null }]);

      await prisma.stockMovement.update({ where: { id: pullOut.id }, data: { serialId: original, previousCustomerId: pullOut.previousCustomerId } });
      await post(dispatcher, `/job-orders/${jo}/usage/reverse`, { reason: 'Wrong materials' }).expect(200);
      await prisma.stockMovement.update({ where: { id: pullOut.id }, data: { previousCustomerId: null } });
      expect(await exceptions()).toEqual([]);
    });

    it('does not list a swap of a soft-deleted job order', async () => {
      await stockCrew();
      const original = await serialId('SN-A');
      const first = await resolvedJo();
      await resolve(first);
      await post(dispatcher, `/job-orders/${first}/usage`, { items: [{ materialId: modem, serialId: original }] }).expect(201);
      const jo = await resolvedJo();
      await resolve(jo);
      const usage = await id(post(dispatcher, `/job-orders/${jo}/usage`, { items: [{ materialId: modem, serialId: await serialId('SN-B'), oldSerialId: original }] }));
      await prisma.stockMovement.updateMany({ where: { sourceId: usage, type: 'PULL_OUT' }, data: { previousCustomerId: null } });
      const exceptions = async () => (await overview(stock)).exceptions!.swapsMissingProvenance.length;
      expect(await exceptions()).toBe(1);
      await prisma.jobOrder.update({ where: { id: jo }, data: { deletedAt: new Date() } });
      expect(await exceptions()).toBe(0);
    });

    it('is open to the Warehouse readers, scoped to the tenant, and validates the range', async () => {
      await stockCrew();
      for (const auth of [admin, stock, dispatcher, viewer]) {
        const r = await overview(auth);
        expect(r).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
        expect(r.byLocation).toHaveLength(3);
        expect(r.usage).toEqual([]);
        expect(r.exceptions).toEqual({ unreceivedPullOuts: [], swapsMissingProvenance: [] });
      }
      const agent = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_AGENT' }));
      await http().get(NOV).set('Authorization', agent).expect(403);
      await http().get(NOV).expect(401);

      expect(await overview(adminB)).toEqual({ from: '2026-11-01', to: '2026-11-30', lowStock: [], byLocation: [], usage: [], exceptions: { unreceivedPullOuts: [], swapsMissingProvenance: [] } });
      await level(stock, connector, 100).expect(200);
      expect((await overview(adminB)).lowStock).toEqual([]);
      expect((await overview(root, `${NOV}&tenantId=${tenantA}`)).lowStock.map((x) => x.code)).toEqual(['DROP-1', 'FC-1']);
      await http().get(NOV).set('Authorization', root).expect(400);
      await http().get('/dashboards/warehouse?from=2026-11-30&to=2026-11-01').set('Authorization', stock).expect(400);
      await http().get('/dashboards/warehouse?from=2025-01-01&to=2026-01-02').set('Authorization', stock).expect(400);
      expect((await overview(stock, '/dashboards/warehouse?from=2026-01-01&to=2026-12-31')).from).toBe('2026-01-01');
    });

    it('gives usage and exceptions as null to a role restricted from USAGE', async () => {
      await stockCrew();
      await level(stock, connector, 100).expect(200);
      const adminId = (await prisma.user.findFirstOrThrow({ where: { tenantId: tenantA, role: 'ADMIN' } })).id;
      await prisma.roleModuleRestriction.create({ data: { tenantId: tenantA, role: 'DISPATCH', module: 'USAGE', createdById: adminId } });
      const r = await overview(dispatcher);
      expect(r.usage).toBeNull();
      expect(r.exceptions).toBeNull();
      expect(r.lowStock.map((x) => x.code)).toEqual(['DROP-1', 'FC-1']);
      expect(r.byLocation).toHaveLength(3);
      expect((await overview(stock)).usage).toEqual([]);
    });

    it('reads only', async () => {
      await stockCrew();
      await level(stock, connector, 100).expect(200);
      const counts = async () => [
        await prisma.stockMovement.count(), await prisma.stockBalance.count(), await prisma.serial.count(), await prisma.reel.count(),
        await prisma.usage.count(), await prisma.auditLog.count(), (await prisma.material.findUniqueOrThrow({ where: { id: connector } })).updatedAt.getTime(),
      ];
      const before = await counts();
      await overview(stock);
      await overview(admin);
      expect(await counts()).toEqual(before);
    });
  });
});
