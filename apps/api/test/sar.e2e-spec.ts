import type { INestApplication } from '@nestjs/common';
import { StorageDisk } from '@nestjs/storage';
import { PNG } from 'pngjs';
import request from 'supertest';
import { businessDay } from '../src/job-orders/numbers.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  bearer,
  createApp,
  createSuperAdmin,
  createTenant,
  createUser,
  resetDb,
} from './helpers.js';

function signature(row: number) {
  const image = new PNG({ width: 32, height: 24 });
  image.data.fill(255);
  for (let i = row * 128; i < row * 128 + 64; i += 4)
    image.data.fill(0, i, i + 3);
  return `data:image/png;base64,${PNG.sync.write(image).toString('base64')}`;
}

const freshSignatures = {
  engineerSignature: signature(3),
  customerSignature: signature(4),
};

describe('service acceptance reports', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let url: string;
  let id: string;
  let tenantId: string;
  let staffId: string;
  let nextCrew: string;
  let staff: string;
  let leader: string;
  let member: string;
  let driver: string;
  let outsider: string;
  let foreign: string;
  let viewer: string;
  const http = () => request(app.getHttpServer());
  const get = (auth: string, suffix = '') =>
    http()
      .get(url + suffix)
      .set('Authorization', auth);
  const put = (auth: string, body: object = {}) =>
    http()
      .put(url)
      .set('Authorization', auth)
      .send({
        expectedRevision: 0,
        engineerSignature: signature(1),
        customerSignature: signature(2),
        materials: [],
        fields: {
          description: 'Repair',
          address_from: 'Calapan',
          service_type: 'Fiber X',
          service_activity_status: 'Completed',
          completion_date: '2026-12-10',
          service_provider_type: 'MSP',
          field_engineers_name: 'Field crew',
          service_provider_name: 'Nexus Test',
          location_area: 'Oriental Mindoro',
          assigned_engineer_name: 'Engineer Test',
          client_name: 'Fe Field',
          client_date_signed: '2026-12-10',
          diagnostic_report: 'Low signal',
          details_of_work_done: 'Replaced connector',
        },
        ...body,
      });

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await resetDb(prisma);
    const root = await createSuperAdmin(prisma);
    const tenant = await createTenant(prisma, root.id);
    const otherTenant = await createTenant(prisma, root.id);
    tenantId = tenant.id;
    const dispatcher = await createUser(prisma, { tenantId, role: 'DISPATCH' });
    staffId = dispatcher.id;
    staff = await bearer(app, dispatcher);
    const users = await Promise.all(
      ['TECHNICIAN', 'TECHNICIAN', 'TECHNICIAN', 'TECHNICIAN', 'VIEWER'].map(
        (role) =>
          createUser(prisma, {
            tenantId,
            role: role as 'TECHNICIAN' | 'VIEWER',
          }),
      ),
    );
    [leader, member, driver, outsider, viewer] = await Promise.all(
      users.map((user) => bearer(app, user)),
    );
    foreign = await bearer(
      app,
      await createUser(prisma, { tenantId: otherTenant.id, role: 'ADMIN' }),
    );
    const admin = await bearer(
      app,
      await createUser(prisma, { tenantId, role: 'ADMIN' }),
    );
    const customer = (
      await http()
        .post('/customers')
        .set('Authorization', admin)
        .send({ firstName: 'Fe', lastName: 'Field' })
        .expect(201)
    ).body;
    id = (
      await http()
        .post('/job-orders')
        .set('Authorization', staff)
        .send({ customerId: customer.id, type: 'REPAIR' })
        .expect(201)
    ).body.id;
    const crew = await http()
      .post('/crews')
      .set('Authorization', staff)
      .send({
        name: 'First',
        leaderId: users[0].id,
        memberIds: [users[1].id],
        driverId: users[2].id,
      })
      .expect(201);
    nextCrew = (
      await http()
        .post('/crews')
        .set('Authorization', staff)
        .send({
          name: 'Second',
          leaderId: users[3].id,
          memberIds: [users[1].id],
        })
        .expect(201)
    ).body.id;
    await http()
      .post(`/job-orders/${id}/transitions`)
      .set('Authorization', staff)
      .send({ to: 'DISPATCHED', crewId: crew.body.id })
      .expect(200);
    url = `/job-orders/${id}/sar`;
  });

  it('publishes a signed folio while dispatched with authorized PDF retrieval', async () => {
    expect((await get(leader).expect(200)).body).toMatchObject({
      canSubmit: true,
      report: null,
    });
    await put(leader, { engineerSignature: '' }).expect(400);
    await put(leader, { fields: { description: 'Repair' } }).expect(400);
    const saved = (await put(member).expect(200)).body;
    expect(saved).toMatchObject({
      number: expect.stringMatching(/^SAR-\d{8}-0001$/),
      revision: 1,
    });
    expect(JSON.stringify(saved)).not.toContain('base64');
    expect((await get(staff).expect(200)).body).toMatchObject({
      canSubmit: false,
      report: saved,
    });
    const pdf = await get(staff, '/pdf')
      .expect(200)
      .expect('Content-Type', 'application/pdf')
      .expect('Cache-Control', 'private, no-store')
      .expect('X-Content-Type-Options', 'nosniff');
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    await get(leader, '/pdf').expect(200);
    await get(foreign, '/pdf').expect(404);
    await get(outsider, '/pdf').expect(404);
    await http().get(`${url}/pdf`).expect(401);
    const file = await prisma.file.findFirstOrThrow({
      where: { mimeType: 'application/pdf' },
    });
    await http()
      .get(`/job-orders/${id}/attachments/${file.id}`)
      .set('Authorization', staff)
      .expect(404);
    expect(
      (await prisma.jobOrder.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('DISPATCHED');
    expect(await prisma.stockMovement.count()).toBe(0);
  });

  it('enforces role, tenant, dispatch date, and assignment boundaries', async () => {
    for (const auth of [driver, outsider, foreign]) {
      await get(auth).expect(404);
      await get(auth, '/pdf').expect(404);
    }
    for (const auth of [driver, outsider]) await put(auth).expect(404);
    await get(viewer).expect(403);
    await put(staff).expect(403);
    await prisma.roleModuleRestriction.create({
      data: {
        tenantId,
        createdById: staffId,
        role: 'DISPATCH',
        module: 'TECHNICIAN_PORTAL',
      },
    });
    await get(staff, '/pdf').expect(403);
    await prisma.jobOrderDispatch.updateMany({
      where: { jobOrderId: id },
      data: { dispatchDate: new Date('2000-01-01') },
    });
    await get(leader).expect(404);
    await put(leader).expect(404);
  });

  it('allows only the current crew to correct a report and rejects duplicate revisions', async () => {
    const first = (await put(leader).expect(200)).body;
    await http()
      .put(`/job-orders/${id}/dispatch`)
      .set('Authorization', staff)
      .send({ crewId: nextCrew })
      .expect(200);
    await get(leader, '/pdf').expect(404);
    await put(leader, { expectedRevision: 1 }).expect(404);
    expect((await get(outsider).expect(200)).body.report.number).toBe(
      first.number,
    );
    const replay = await put(member, { expectedRevision: 1 }).expect(400);
    expect(replay.body.fields).toMatchObject({
      engineerSignature: expect.any(String),
      customerSignature: expect.any(String),
    });
    const results = await Promise.all([
      put(member, { expectedRevision: 1, ...freshSignatures }),
      put(outsider, { expectedRevision: 1, ...freshSignatures }),
    ]);
    expect(results.map((res) => res.status).sort((a, b) => a - b)).toEqual([
      200, 409,
    ]);
    expect((await get(staff).expect(200)).body.report).toMatchObject({
      number: first.number,
      revision: 2,
    });
    expect(await prisma.file.count()).toBe(6);
  });

  it('keeps the previous PDF when a later storage write fails', async () => {
    await put(leader).expect(200);
    const before = (await get(staff, '/pdf').expect(200)).body;
    const disk = app.get(StorageDisk);
    const realPut = disk.put.bind(disk);
    const attemptedKeys: string[] = [];
    const failure = vi
      .spyOn(disk, 'put')
      .mockImplementation((key, data, options) => {
        attemptedKeys.push(key);
        if (options?.contentType === 'application/pdf')
          return Promise.reject(new Error('Test disk write failure'));
        return realPut(key, data, options);
      });
    try {
      await put(leader, { expectedRevision: 1, ...freshSignatures }).expect(
        500,
      );
    } finally {
      failure.mockRestore();
    }
    expect((await get(staff, '/pdf').expect(200)).body).toEqual(before);
    expect(await prisma.file.count()).toBe(3);
    expect(attemptedKeys).toHaveLength(3);
    expect(
      await Promise.all(attemptedKeys.map((key) => disk.exists(key))),
    ).toEqual([false, false, false]);
  });

  it('allows signed submission after Dispatch resolves the job', async () => {
    const attempt = await prisma.jobOrderDispatch.findFirstOrThrow({ where: { jobOrderId: id, statusAtEnd: null } });
    await http()
      .post(`/job-orders/${id}/transitions`)
      .set('Authorization', staff)
      .send({
        to: 'RESOLVED',
        expectedDispatchId: attempt.id,
        accountNumber: 'ACC-SAR',
        completedAt: new Date(Date.now() + 60_000),
      })
      .expect(200);
    expect((await get(member).expect(200)).body.canSubmit).toBe(true);
    await put(member).expect(200);
    expect(
      (await prisma.jobOrder.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('RESOLVED');
  });

  it('records catalog material quantities after stock is used', async () => {
    const unit = await prisma.unit.create({
      data: { tenantId, name: 'm', createdById: staffId, updatedById: staffId },
    });
    const material = await prisma.material.create({
      data: {
        tenantId,
        unitId: unit.id,
        code: 'DROP',
        description: 'Drop cable',
        kind: 'REEL',
        createdById: staffId,
        updatedById: staffId,
      },
    });
    const location = await prisma.stockLocation.create({
      data: {
        tenantId,
        name: 'Test warehouse',
        type: 'WAREHOUSE',
        createdById: staffId,
        updatedById: staffId,
      },
    });
    const reel = await prisma.reel.create({
      data: {
        tenantId,
        materialId: material.id,
        locationId: location.id,
        reelNo: 'REEL-1',
        totalMeters: 50,
        remainingMeters: 0,
        createdById: staffId,
        updatedById: staffId,
      },
    });
    const row = {
      materialId: material.id,
      reelNumber: reel.reelNo,
      quantity: 25,
      startMeter: 36,
      endMeter: 11,
    };
    await put(leader, { materials: [{ ...row, quantity: 24 }] }).expect(400);
    // A serial or reel taken back by a delivery reversal (soft-deleted) is not stock a SAR can name.
    const audit = { tenantId, unitId: unit.id, createdById: staffId, updatedById: staffId };
    const onu = await prisma.material.create({
      data: { ...audit, code: 'ONU', description: 'ONU', kind: 'SERIALIZED' },
    });
    const drop2 = await prisma.material.create({
      data: { ...audit, code: 'CBL2', description: 'Spare cable', kind: 'REEL' },
    });
    const { unitId: _, ...owned } = audit;
    await prisma.serial.create({
      data: {
        ...owned,
        materialId: onu.id,
        serialNo: 'SN-GONE',
        status: 'GOOD',
        locationId: location.id,
        deletedAt: new Date(),
      },
    });
    await prisma.reel.create({
      data: {
        ...owned,
        materialId: drop2.id,
        reelNo: 'REEL-GONE',
        totalMeters: 50,
        remainingMeters: 50,
        locationId: location.id,
        deletedAt: new Date(),
      },
    });
    const serialRow = {
      materialId: onu.id,
      newSerial: 'SN-GONE',
      quantity: 1,
      modem: false,
    };
    expect(
      (await put(leader, { materials: [row, serialRow] }).expect(400)).body
        .message,
    ).toMatch(/unknown or already listed/);
    const reelRow = {
      materialId: drop2.id,
      reelNumber: 'REEL-GONE',
      quantity: 1,
      startMeter: 2,
      endMeter: 1,
    };
    expect(
      (await put(leader, { materials: [row, reelRow] }).expect(400)).body
        .message,
    ).toMatch(/reel does not match/);
    expect(
      (await put(leader, { materials: [row] }).expect(200)).body.materials,
    ).toMatchObject([{ quantity: 25, material: { code: 'DROP', unit: 'm' } }]);
    await prisma.material.update({
      where: { id: material.id },
      data: { description: 'Renamed cable' },
    });
    await prisma.unit.update({
      where: { id: unit.id },
      data: { name: 'meter' },
    });
    const catalog = (await get(leader, '/materials?q=DROP').expect(200)).body;
    expect(catalog).toMatchObject([
      { id: material.id, name: 'Drop cable', unit: 'm' },
    ]);
    const corrected = await put(leader, {
      expectedRevision: 1,
      ...freshSignatures,
      materials: [row],
    }).expect(200);
    expect(corrected.body.materials).toMatchObject([
      { quantity: 25, material: { name: 'Drop cable', unit: 'm' } },
    ]);
    expect(
      (await prisma.reel.findUniqueOrThrow({ where: { id: reel.id } }))
        .remainingMeters,
    ).toBe(0);
    expect((await get(leader).expect(200)).body.report.number).toContain(
      businessDay(new Date(), 'Asia/Manila').replaceAll('-', ''),
    );
  });
});
