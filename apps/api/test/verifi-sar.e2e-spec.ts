import type { INestApplication } from '@nestjs/common';
import { PNG } from 'pngjs';
import request from 'supertest';
import { businessDay } from '../src/job-orders/numbers.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SarService } from '../src/verifi/sar/sar.service.js';
import { createApp, createSuperAdmin, resetDb } from './helpers.js';
import { dispatchedJobOrder, verifiTenant, type VerifiTenant } from './verifi-fixtures.js';

// A signature with visible ink, as the Nexus SAR test draws one.
function signature(row: number) {
  const image = new PNG({ width: 32, height: 24 });
  image.data.fill(255);
  for (let i = row * 128; i < row * 128 + 64; i += 4) image.data.fill(0, i, i + 3);
  return `data:image/png;base64,${PNG.sync.write(image).toString('base64')}`;
}

/** A complete repair SAR, submitted through Nexus's own endpoint (the same payload the Nexus SAR tests use). */
const sarBody = (revision = 0) => ({
  expectedRevision: revision,
  // Nexus refuses a revision that reuses the previous signatures, so each revision draws new ones.
  engineerSignature: signature(1 + revision * 2),
  customerSignature: signature(2 + revision * 2),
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
});

describe('VeriFi and the Nexus SAR (M9)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: VerifiTenant;
  let b: VerifiTenant;
  const http = () => request(app.getHttpServer());

  async function openedRepair(t: VerifiTenant = a) {
    // Nexus lets a technician fill the SAR only on the dispatch day, in the tenant's timezone.
    const { timezone } = await prisma.tenant.findUniqueOrThrow({ where: { id: t.id } });
    const jo = await dispatchedJobOrder(app, prisma, t, { type: 'REPAIR', day: businessDay(new Date(), timezone) });
    const { id } = (await http().post(`/verifi/job-orders/${jo.id}/open`).set('Authorization', t.auth.leader).expect(200)).body;
    return { jobId: id as string, jobOrderId: jo.id };
  }
  const jobSar = async (jobId: string, auth = a.auth.leader) => (await http().get(`/verifi/jobs/${jobId}`).set('Authorization', auth).expect(200)).body.sar;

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
    a = await verifiTenant(app, prisma, root.id);
    b = await verifiTenant(app, prisma, root.id);
  });

  it('shows no SAR until the technician submits it in Nexus, then the completed, signed SAR and where Nexus serves it', async () => {
    const { jobId, jobOrderId } = await openedRepair();
    expect(await jobSar(jobId)).toEqual({
      state: 'MISSING', id: null, number: null, revision: null, submittedAt: null,
      signedBy: { engineer: false, customer: false },
      links: { form: `/job-orders/${jobOrderId}/sar`, pdf: null },
    });

    const report = (await http().put(`/job-orders/${jobOrderId}/sar`).set('Authorization', a.auth.member).send(sarBody()).expect(200)).body;
    const sar = await jobSar(jobId, a.auth.admin);
    expect(sar).toMatchObject({
      state: 'COMPLETED', number: report.number, revision: 1,
      signedBy: { engineer: true, customer: true },
      links: { form: `/job-orders/${jobOrderId}/sar`, pdf: `/job-orders/${jobOrderId}/sar/pdf` },
    });

    // The link is Nexus's own PDF, for the same people; VeriFi renders none.
    const pdf = await http().get(sar.links.pdf).set('Authorization', a.auth.leader).expect(200).expect('Content-Type', 'application/pdf');
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');

    // A correction is a new Nexus revision; VeriFi follows the latest one.
    await http().put(`/job-orders/${jobOrderId}/sar`).set('Authorization', a.auth.leader).send(sarBody(1)).expect(200);
    expect((await jobSar(jobId)).revision).toBe(2);
  });

  it('allows submission only with the completed Nexus SAR signed by both parties', async () => {
    const service = app.get(SarService);
    const { jobOrderId } = await openedRepair();
    expect(await service.submitBlocker(a.id, jobOrderId)).toBe('Complete and sign the digital SAR before submission.');
    await http().put(`/job-orders/${jobOrderId}/sar`).set('Authorization', a.auth.leader).send(sarBody()).expect(200);
    expect(await service.submitBlocker(a.id, jobOrderId)).toBeNull();

    // A signature no longer on record (soft-deleted file) no longer counts as signed.
    const revision = await prisma.serviceAcceptanceReportRevision.findFirstOrThrow({ where: { report: { jobOrderId } } });
    await prisma.file.update({ where: { id: revision.customerSignatureFileId }, data: { deletedAt: new Date() } });
    expect(await service.submitBlocker(a.id, jobOrderId)).toBe('Complete and sign the digital SAR before submission.');
    expect((await service.summary(a.id, jobOrderId)).state).toBe('UNSIGNED');
    // Another tenant never sees it.
    expect((await service.summary(b.id, jobOrderId)).state).toBe('MISSING');
  });

  it('keeps no SAR of its own: no VeriFi SAR tables, and no VeriFi SAR or PDF routes', async () => {
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'verifi_%'`;
    expect(tables.map((t) => t.tablename).filter((t) => t.includes('sar'))).toEqual([]);
    const { jobId } = await openedRepair();
    for (const path of ['sar', 'sar/pdf', 'materials']) await http().get(`/verifi/jobs/${jobId}/${path}`).set('Authorization', a.auth.leader).expect(404);
  });
});
