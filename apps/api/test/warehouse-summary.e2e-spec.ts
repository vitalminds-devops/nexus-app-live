import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { businessDay } from '../src/job-orders/numbers.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';

// Tenants default to Asia/Manila (UTC+8, no DST): its month starts 8 hours before the UTC month, so a row one
// minute into the Manila month proves the strips use the tenant timezone, not UTC.
const manilaMonthStart = () => {
  const local = new Date(Date.now() + 8 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - 8 * 3_600_000);
};
const MIN = 60_000;

describe('KPI summary endpoints: warehouse (Task 6)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let rootId: string;
  let root: string;
  let tenantA: string;
  let tenantB: string;
  let stock: string;
  let viewer: string;
  let dispatcher: string;
  let technician: string;
  let technicianId: string;
  let adminB: string;
  let salesAgent: string;
  let inside: Date;
  let before: Date;
  let seq = 0;
  // tenant A fixtures
  let pc: string;
  let set: string;
  let onu: string;
  let stb: string;
  let cable: string;
  let main: string;
  let main2: string;
  let van: string;
  let customerA: string;
  let customerA2: string;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  const get = (auth: string, url: string) => request(app.getHttpServer()).get(url).set('Authorization', auth);
  const body = async (auth: string, url: string) => (await get(auth, url).expect(200)).body;
  const actors = () => ({ createdById: rootId, updatedById: rootId });

  const unit = (tenantId: string, name: string) => prisma.unit.create({ data: { tenantId, name, ...actors() } });
  const material = (tenantId: string, unitId: string, kind: 'SERIALIZED' | 'REEL' | 'BULK', code: string) =>
    prisma.material.create({ data: { tenantId, unitId, kind, code, description: code, ...actors() } });
  const location = (tenantId: string, name: string, type: 'WAREHOUSE' | 'CREW' | 'OTHER') =>
    prisma.stockLocation.create({ data: { tenantId, name, type, ...actors() } });
  const serial = (tenantId: string, materialId: string, status: string, locationId: string | null, extra: Record<string, unknown> = {}) =>
    prisma.serial.create({ data: { tenantId, materialId, serialNo: `SN-${++seq}`, status: status as never, locationId, ...actors(), ...extra } });
  const reel = (tenantId: string, materialId: string, locationId: string, totalMeters: number, remainingMeters: number, extra: Record<string, unknown> = {}) =>
    prisma.reel.create({ data: { tenantId, materialId, locationId, reelNo: `R-${++seq}`, totalMeters, remainingMeters, ...actors(), ...extra } });
  const movement = (tenantId: string, type: string, materialId: string, locationId: string, sourceType: string, extra: Record<string, unknown> = {}) =>
    prisma.stockMovement.create({
      data: { tenantId, type: type as never, materialId, locationId, quantity: 1, sourceType, sourceId: crypto.randomUUID(), createdById: rootId, ...extra },
    });
  const jobOrder = (customerId: string) =>
    prisma.jobOrder.create({
      data: { tenantId: tenantA, customerId, joNumber: `JO-${++seq}`, type: 'ACTIVATION', status: 'ACTIVATED', source: 'INTERNAL', joAt: new Date(), ...actors() },
    });

  beforeEach(async () => {
    await resetDb(prisma);
    const rootUser = await createSuperAdmin(prisma);
    rootId = rootUser.id;
    root = await bearer(app, rootUser);
    tenantA = (await createTenant(prisma, rootId)).id;
    tenantB = (await createTenant(prisma, rootId)).id;
    stock = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'INVENTORY_STAFF' }));
    viewer = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'VIEWER' }));
    dispatcher = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'DISPATCH' }));
    const tech = await createUser(prisma, { tenantId: tenantA, role: 'TECHNICIAN' });
    technicianId = tech.id;
    technician = await bearer(app, tech);
    salesAgent = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_AGENT' }));
    adminB = await bearer(app, await createUser(prisma, { tenantId: tenantB, role: 'ADMIN' }));
    inside = new Date(manilaMonthStart().getTime() + MIN);
    before = new Date(manilaMonthStart().getTime() - MIN);

    pc = (await unit(tenantA, 'pc')).id;
    set = (await unit(tenantA, 'set')).id;
    onu = (await material(tenantA, pc, 'SERIALIZED', 'ONU')).id;
    stb = (await material(tenantA, set, 'SERIALIZED', 'STB')).id;
    cable = (await material(tenantA, pc, 'REEL', 'CABLE')).id;
    main = (await location(tenantA, 'Main', 'WAREHOUSE')).id;
    main2 = (await location(tenantA, 'Main 2', 'WAREHOUSE')).id;
    van = (await location(tenantA, 'Van', 'CREW')).id;
    customerA = (await prisma.customer.create({ data: { tenantId: tenantA, status: 'ACTIVE', firstName: 'A', lastName: 'One', ...actors() } })).id;
    customerA2 = (await prisma.customer.create({ data: { tenantId: tenantA, status: 'ACTIVE', firstName: 'A', lastName: 'Two', ...actors() } })).id;
  });

  it('every warehouse strip refuses a role without the module and an anonymous caller', async () => {
    const warehouse = ['/stock/kpis', '/serials/summary', '/deliveries/summary', '/transfers/summary', '/stock/movements/summary'];
    for (const url of warehouse) {
      await request(app.getHttpServer()).get(url).expect(401);
      await get(technician, url).expect(403);
      await get(salesAgent, url).expect(403);
    }
    await get(technician, '/usages/summary').expect(403);
    await get(dispatcher, '/terminated-subscriber-recoveries/summary').expect(403);
    await get(salesAgent, '/tool-declarations/summary').expect(403);
    await get(viewer, '/tool-declarations/summary').expect(403);
  });

  it('a platform administrator must name the tenant', async () => {
    await get(root, '/stock/kpis').expect(400);
    await serial(tenantA, onu, 'GOOD', main);
    expect(await body(root, `/stock/kpis?tenantId=${tenantA}`)).toEqual({ units: [{ unit: 'pc', inWarehouses: 1, withCrews: 0, defective: 0, pulledOut: 0 }] });
  });

  it('stock: serialized units only, one line per unit, never summed across units', async () => {
    const outside = await location(tenantA, 'Elsewhere', 'OTHER');
    for (let i = 0; i < 2; i++) await serial(tenantA, onu, 'GOOD', main);
    await serial(tenantA, onu, 'GOOD', van);
    await serial(tenantA, onu, 'GOOD', outside.id);
    await serial(tenantA, onu, 'DEFECTIVE', main);
    await serial(tenantA, onu, 'PULLED_OUT', main);
    await serial(tenantA, onu, 'INSTALLED', null, { customerId: customerA });
    await serial(tenantA, onu, 'GOOD', main, { deletedAt: new Date() });
    await serial(tenantA, stb, 'GOOD', main);
    await serial(tenantA, stb, 'DEFECTIVE', main);
    await serial(tenantA, stb, 'DEFECTIVE', van);
    await reel(tenantA, cable, main, 1000, 1000);
    const other = await material(tenantB, (await unit(tenantB, 'pc')).id, 'SERIALIZED', 'ONU');
    for (let i = 0; i < 5; i++) await serial(tenantB, other.id, 'GOOD', (await location(tenantB, `B${i}`, 'WAREHOUSE')).id);

    const expected = {
      units: [
        { unit: 'pc', inWarehouses: 2, withCrews: 1, defective: 1, pulledOut: 1 },
        { unit: 'set', inWarehouses: 1, withCrews: 0, defective: 2, pulledOut: 0 },
      ],
    };
    expect(await body(stock, '/stock/kpis')).toEqual(expected);
    expect(await body(viewer, '/stock/kpis')).toEqual(expected);
    expect(await body(adminB, '/stock/kpis')).toEqual({ units: [{ unit: 'pc', inWarehouses: 5, withCrews: 0, defective: 0, pulledOut: 0 }] });
  });

  it('serials and reels: per-unit serial statuses; reel count, metres, nearly empty (under 10%), on crews', async () => {
    await serial(tenantA, onu, 'GOOD', main);
    await serial(tenantA, onu, 'GOOD', van);
    await serial(tenantA, onu, 'INSTALLED', null, { customerId: customerA });
    await serial(tenantA, onu, 'DEFECTIVE', main);
    await serial(tenantA, onu, 'PULLED_OUT', main);
    await serial(tenantA, onu, 'GOOD', main, { deletedAt: new Date() });
    await serial(tenantA, stb, 'GOOD', main);
    await serial(tenantA, stb, 'DEFECTIVE', main);
    await serial(tenantA, stb, 'DEFECTIVE', main);
    await reel(tenantA, cable, main, 1000, 500);
    await reel(tenantA, cable, van, 1000, 50);
    await reel(tenantA, cable, main, 1000, 100); // exactly 10%: not nearly empty
    await reel(tenantA, cable, main, 1000, 5, { deletedAt: new Date() });

    expect(await body(stock, '/serials/summary')).toEqual({
      serials: [
        { unit: 'pc', inStock: 2, installed: 1, defective: 1, pulledOut: 1 },
        { unit: 'set', inStock: 1, installed: 0, defective: 2, pulledOut: 0 },
      ],
      reels: { count: 3, metersLeft: 650, nearlyEmpty: 1, onCrews: 1 },
    });
    expect(await body(adminB, '/serials/summary')).toEqual({ serials: [], reels: { count: 0, metersLeft: 0, nearlyEmpty: 0, onCrews: 0 } });
  });

  it('deliveries: this month in the tenant timezone, received, reversed, without documents', async () => {
    const today = businessDay(new Date(), 'Asia/Manila');
    const lastMonth = businessDay(before, 'Asia/Manila');
    const delivery = (tenantId: string, locationId: string, deliveryDate: string) =>
      prisma.delivery.create({ data: { tenantId, locationId, deliveryDate: new Date(deliveryDate), ...actors() } });
    const withFile = await delivery(tenantA, main, today);
    await prisma.file.create({
      data: { tenantId: tenantA, ownerType: 'DELIVERY', ownerId: withFile.id, kind: 'DELIVERY_DOCUMENT', originalName: 'dr.pdf', mimeType: 'application/pdf', sizeBytes: 1, sha256: 'x', storageKey: `k-${++seq}`, ...actors() },
    });
    const removedFile = await delivery(tenantA, main, today);
    await prisma.file.create({
      data: { tenantId: tenantA, ownerType: 'DELIVERY', ownerId: removedFile.id, kind: 'DELIVERY_DOCUMENT', originalName: 'dr.pdf', mimeType: 'application/pdf', sizeBytes: 1, sha256: 'x', storageKey: `k-${++seq}`, deletedAt: new Date(), ...actors() },
    });
    const reversed = await delivery(tenantA, main, today);
    await prisma.deliveryReversal.create({ data: { tenantId: tenantA, deliveryId: reversed.id, reason: 'wrong', ...actors() } });
    await delivery(tenantA, main, lastMonth);
    const locB = await location(tenantB, 'B main', 'WAREHOUSE');
    await delivery(tenantB, locB.id, today);

    expect(await body(stock, '/deliveries/summary')).toEqual({ thisMonth: 3, received: 2, reversed: 1, withoutDocuments: 1 });
    expect(await body(adminB, '/deliveries/summary')).toEqual({ thisMonth: 1, received: 1, reversed: 0, withoutDocuments: 1 });
  });

  it('transfers: documents, lines moved (a count), to crews, between warehouses', async () => {
    const transfer = async (from: string, to: string, lines: number, createdAt: Date) => {
      const t = await prisma.transfer.create({ data: { tenantId: tenantA, fromLocationId: from, toLocationId: to, remarks: 'x', createdAt, ...actors() } });
      for (let i = 0; i < lines; i++) await movement(tenantA, 'TRANSFER_OUT', onu, from, 'TRANSFER', { sourceId: t.id, createdAt });
    };
    await transfer(main, van, 2, inside);
    await transfer(main, main2, 1, inside);
    await transfer(main, van, 1, before);

    expect(await body(stock, '/transfers/summary')).toEqual({ thisMonth: 2, moved: 3, toCrews: 1, betweenWarehouses: 1 });
    expect(await body(adminB, '/transfers/summary')).toEqual({ thisMonth: 0, moved: 0, toCrews: 0, betweenWarehouses: 0 });
  });

  it('movements: ledger lines this month by type; the list takes a type filter', async () => {
    await movement(tenantA, 'DELIVERY', onu, main, 'DELIVERY', { createdAt: inside });
    await movement(tenantA, 'DELIVERY', cable, main, 'DELIVERY', { createdAt: inside, quantity: 500 });
    await movement(tenantA, 'DELIVERY', onu, main, 'DELIVERY', { createdAt: before });
    await movement(tenantA, 'USAGE', onu, van, 'USAGE', { createdAt: inside, quantity: -1 });
    for (let i = 0; i < 3; i++) await movement(tenantA, 'TRANSFER_OUT', onu, main, 'TRANSFER', { createdAt: inside, quantity: -1 });
    await movement(tenantA, 'ADJUSTMENT', onu, main, 'ADJUSTMENT', { createdAt: inside });
    const locB = await location(tenantB, 'B main', 'WAREHOUSE');
    const matB = await material(tenantB, (await unit(tenantB, 'pc')).id, 'BULK', 'FC');
    await movement(tenantB, 'DELIVERY', matB.id, locB.id, 'DELIVERY', { createdAt: inside });

    expect(await body(stock, '/stock/movements/summary')).toEqual({ received: 2, used: 1, transferred: 3, adjusted: 1 });
    expect(await body(adminB, '/stock/movements/summary')).toEqual({ received: 1, used: 0, transferred: 0, adjusted: 0 });

    const types = async (query: string) => (await body(stock, `/stock/movements${query}`)).map((m: { type: string }) => m.type);
    expect(await types('')).toHaveLength(8);
    expect(await types('?type=USAGE')).toEqual(['USAGE']);
    expect((await types('?type=DELIVERY')).every((t: string) => t === 'DELIVERY')).toBe(true);
    expect(await types('?type=DELIVERY')).toHaveLength(3);
    await get(stock, '/stock/movements?type=NOPE').expect(400);
  });

  it('usage: this month, distinct materials and customers of live usages, undone', async () => {
    const usage = async (customerId: string, createdAt: Date, extra: Record<string, unknown> = {}) => {
      const jo = await jobOrder(customerId);
      return prisma.usage.create({ data: { tenantId: tenantA, jobOrderId: jo.id, locationId: van, createdAt, ...actors(), ...extra } });
    };
    const u1 = await usage(customerA, inside);
    await movement(tenantA, 'USAGE', onu, van, 'USAGE', { sourceId: u1.id, createdAt: inside, quantity: -1 });
    await movement(tenantA, 'USAGE', cable, van, 'USAGE', { sourceId: u1.id, createdAt: inside, quantity: -20 });
    const u2 = await usage(customerA, inside);
    await movement(tenantA, 'USAGE', onu, van, 'USAGE', { sourceId: u2.id, createdAt: inside, quantity: -1 });
    const undone = await usage(customerA2, inside, { reversedAt: new Date(), reversedById: rootId, reversalReason: 'oops' });
    await movement(tenantA, 'USAGE', (await material(tenantA, pc, 'BULK', 'FC')).id, van, 'USAGE', { sourceId: undone.id, createdAt: inside, quantity: -1 });
    await usage(customerA2, before);

    const expected = { thisMonth: 3, materialsUsed: 2, customersServed: 1, undone: 1 };
    expect(await body(stock, '/usages/summary')).toEqual(expected);
    expect(await body(dispatcher, '/usages/summary')).toEqual(expected);
    expect(await body(adminB, '/usages/summary')).toEqual({ thisMonth: 0, materialsUsed: 0, customersServed: 0, undone: 0 });
  });

  it('recoveries: this month, back in stock, defective, distinct customers', async () => {
    const recovery = async (customerId: string, status: string, pulledOutAt: Date) => {
      const s = await serial(tenantA, onu, status, main);
      return prisma.terminatedSubscriberRecovery.create({ data: { tenantId: tenantA, customerId, serialId: s.id, locationId: main, pulledOutAt, createdById: rootId } });
    };
    await recovery(customerA, 'GOOD', inside);
    await recovery(customerA, 'DEFECTIVE', inside);
    await recovery(customerA2, 'TERMINATED', inside);
    await recovery(customerA2, 'GOOD', before);

    expect(await body(stock, '/terminated-subscriber-recoveries/summary')).toEqual({ thisMonth: 3, backInStock: 1, defective: 1, customers: 2 });
    expect(await body(adminB, '/terminated-subscriber-recoveries/summary')).toEqual({ thisMonth: 0, backInStock: 0, defective: 0, customers: 0 });
  });

  it('tool declarations: this month, technicians, with and without files; a technician counts their own', async () => {
    const other = await createUser(prisma, { tenantId: tenantA, role: 'TECHNICIAN' });
    const declare = async (technicianId: string, createdAt: Date, opts: { file?: boolean; deleted?: boolean } = {}) => {
      const d = await prisma.toolDeclaration.create({
        data: { tenantId: tenantA, technicianId, category: 'OSP', createdAt, deletedAt: opts.deleted ? new Date() : null, ...actors() },
      });
      if (opts.file) {
        await prisma.file.create({
          data: { tenantId: tenantA, ownerType: 'TOOL_DECLARATION', ownerId: d.id, kind: 'DECLARATION_EVIDENCE', originalName: 'p.png', mimeType: 'image/png', sizeBytes: 1, sha256: 'x', storageKey: `k-${++seq}`, ...actors() },
        });
      }
    };
    await declare(technicianId, inside, { file: true });
    await declare(technicianId, inside);
    await declare(other.id, inside, { file: true });
    await declare(other.id, inside, { file: true, deleted: true });
    await declare(other.id, before, { file: true });
    const techB = await createUser(prisma, { tenantId: tenantB, role: 'TECHNICIAN' });
    await prisma.toolDeclaration.create({ data: { tenantId: tenantB, technicianId: techB.id, category: 'OSP', createdAt: inside, ...actors() } });

    expect(await body(stock, '/tool-declarations/summary')).toEqual({ declarations: 3, technicians: 2, withFiles: 2, withoutFiles: 1 });
    expect(await body(technician, '/tool-declarations/summary')).toEqual({ declarations: 2, technicians: 1, withFiles: 1, withoutFiles: 1 });
    expect(await body(adminB, '/tool-declarations/summary')).toEqual({ declarations: 1, technicians: 1, withFiles: 0, withoutFiles: 1 });
    expect(await body(root, `/tool-declarations/summary?tenantId=${tenantA}`)).toEqual({ declarations: 3, technicians: 2, withFiles: 2, withoutFiles: 1 });
  });
});
