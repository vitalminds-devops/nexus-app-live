import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { assignedDispatch } from '../../job-orders/dispatches.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export const REVIEW_PAGE_SIZE = 20;
const tenant = (tenantId: string | null) => (tenantId ? { tenantId } : {});
const person = { select: { id: true, firstName: true, lastName: true } } as const;
const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim();

/** The status filters on Review: a retake means sent back by the checks (RETAKE_REQUIRED) or failed outright. */
const REVIEW_STATUS = { PASSED: ['PASSED'], PENDING: ['PENDING'], RETAKE: ['RETAKE_REQUIRED', 'FAILED'] } as const;
export type ReviewStatus = keyof typeof REVIEW_STATUS;

@Injectable()
export class ManagementRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Active photos sent since `since`, newest first (Admin → Review). */
  async review(tenantId: string | null, since: Date, status: ReviewStatus | undefined, page: number) {
    const where: Prisma.VerifiPhotoWhereInput = {
      ...tenant(tenantId),
      active: true,
      createdAt: { gte: since },
      ...(status && { status: { in: [...REVIEW_STATUS[status]] } }),
    };
    const [total, rows] = await Promise.all([
      this.prisma.verifiPhoto.count({ where }),
      this.prisma.verifiPhoto.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * REVIEW_PAGE_SIZE,
        take: REVIEW_PAGE_SIZE,
        select: {
          id: true,
          category: true,
          status: true,
          createdAt: true,
          createdBy: person,
          job: { select: { id: true, status: true, jobOrder: { select: { joNumber: true, customer: { select: { firstName: true, lastName: true } } } } } },
          verifications: { orderBy: { createdAt: 'desc' }, take: 1, select: { summary: true, suggestion: true } },
          decisions: { orderBy: { createdAt: 'desc' }, take: 1, select: { reason: true, createdAt: true } },
        },
      }),
    ]);
    return {
      total,
      rows: rows.map(({ createdBy, job, ...p }) => ({
        ...p,
        technician: fullName(createdBy),
        job: { id: job.id, status: job.status, joNumber: job.jobOrder.joNumber, customerName: fullName(job.jobOrder.customer) },
      })),
    };
  }

  /** What Reports counts: photos sent, admin send-backs and jobs approved since `since`. */
  async reportRows(tenantId: string | null, since: Date) {
    const [photos, decisions, jobs] = await Promise.all([
      this.prisma.verifiPhoto.findMany({
        where: { ...tenant(tenantId), createdAt: { gte: since } },
        select: { category: true, status: true, replacesId: true, createdBy: person, replaces: { select: { _count: { select: { decisions: true } } } } },
      }),
      this.prisma.verifiReviewDecision.findMany({ where: { ...tenant(tenantId), createdAt: { gte: since } }, select: { photo: { select: { createdBy: person } } } }),
      // An approved job's last change is its submit, so its updater is who submitted it.
      this.prisma.verifiJob.findMany({ where: { ...tenant(tenantId), status: 'APPROVED', approvedAt: { gte: since } }, select: { updatedBy: person } }),
    ]);
    return {
      photos: photos.map((p) => ({
        category: p.category,
        status: p.status,
        technicianId: p.createdBy.id,
        technician: fullName(p.createdBy),
        replacesId: p.replacesId,
        replacedWasSentBack: (p.replaces?._count.decisions ?? 0) > 0,
      })),
      decisions: decisions.map((d) => ({ technicianId: d.photo.createdBy.id, technician: fullName(d.photo.createdBy) })),
      jobs: jobs.map((j) => ({ technicianId: j.updatedBy.id, technician: fullName(j.updatedBy) })),
    };
  }

  /** Jobs not yet approved, with their active photo counts (Admin → Overview, the dashboard). */
  openJobs(tenantId: string | null, technicianId: string | null) {
    return this.prisma.verifiJob.findMany({
      where: {
        ...tenant(tenantId),
        status: { not: 'APPROVED' },
        ...(technicianId && { jobOrder: { dispatches: { some: assignedDispatch(technicianId) } } }),
      },
      select: {
        id: true,
        tenantId: true,
        jobOrderId: true,
        status: true,
        photos: { where: { active: true }, select: { status: true } },
      },
    });
  }

  approvedJobs(tenantId: string | null) {
    return this.prisma.verifiJob.count({ where: { ...tenant(tenantId), status: 'APPROVED' } });
  }

  /** Photos per day of the tenant's calendar since `since`, by outcome. */
  photosByDay(tenantId: string | null, since: Date) {
    return this.prisma.$queryRaw<{ day: string; passed: number; retake: number; pending: number }[]>`
      SELECT to_char((p.created_at AT TIME ZONE t.timezone)::date, 'YYYY-MM-DD') AS day,
             count(*) FILTER (WHERE p.status = 'PASSED')::int AS passed,
             count(*) FILTER (WHERE p.status IN ('RETAKE_REQUIRED', 'FAILED'))::int AS retake,
             count(*) FILTER (WHERE p.status = 'PENDING')::int AS pending
      FROM verifi_photos p JOIN tenants t ON t.id = p.tenant_id
      WHERE p.active AND p.created_at >= ${since} AND (${tenantId}::uuid IS NULL OR p.tenant_id = ${tenantId}::uuid)
      GROUP BY 1 ORDER BY 1`;
  }

  photoTotals(tenantId: string | null) {
    return this.prisma.verifiPhoto.groupBy({ by: ['status'], where: { ...tenant(tenantId), active: true }, _count: true });
  }

  /** AI checks since `since`: how many ran and how many passed. */
  async checks(tenantId: string | null, since: Date) {
    const runs = await this.prisma.verifiVerificationRun.groupBy({
      by: ['status'],
      where: { createdAt: { gte: since }, ...(tenantId && { photo: { tenantId } }) },
      _count: true,
    });
    const total = runs.reduce((n, r) => n + r._count, 0);
    return { checks: total, passed: runs.find((r) => r.status === 'PASSED')?._count ?? 0 };
  }

  async tokensSince(tenantId: string | null, since: Date) {
    const usage = await this.prisma.verifiAiUsage.aggregate({
      where: { ...tenant(tenantId), createdAt: { gte: since } },
      _sum: { inputTokens: true, outputTokens: true },
      _count: true,
    });
    return { tokens: (usage._sum.inputTokens ?? 0) + (usage._sum.outputTokens ?? 0), calls: usage._count };
  }
}
