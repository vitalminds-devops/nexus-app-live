import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { assignedDispatch } from '../../job-orders/dispatches.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { RequirementSnapshot } from '../domain/job-requirements.js';
import { isUniqueViolation, serializable, type VerifiTx } from '../shared/verifi-tx.js';

export type { VerifiTx };

export const JOBS_PAGE_SIZE = 15;

export interface NewJob {
  tenantId: string;
  jobOrderId: string;
  installationType: string;
  scenarios: Record<string, boolean>;
  createdById: string;
  requirements: { code: string; minPhotos: number; optional: boolean; snapshot: RequirementSnapshot }[];
}

export interface JobListFilter {
  /** Null tenant = Super Administrator. */
  tenantId: string | null;
  /** Set for a technician: only job orders they lead or are a member of. */
  technicianId: string | null;
  q?: string;
  serviceType?: string;
  status?: 'IN_PROGRESS' | 'APPROVED';
  page: number;
}

const tenant = (tenantId: string | null) => (tenantId ? { tenantId } : {});

/** verifi_jobs and their requirement snapshots and photos. Every query is scoped through verifi_jobs.tenant_id (0013). */
@Injectable()
export class JobsRepository {
  constructor(private readonly prisma: PrismaService) {}

  summaryForJobOrder(tenantId: string | null, jobOrderId: string) {
    return this.prisma.verifiJob.findFirst({ where: { jobOrderId, ...tenant(tenantId) }, select: { id: true, status: true, activation: true } });
  }

  findByJobOrder(tenantId: string | null, jobOrderId: string) {
    return this.prisma.verifiJob.findFirst({ where: { jobOrderId, ...tenant(tenantId) }, select: { id: true } });
  }

  /**
   * Runs `work` in one transaction. Resolves null when another request created the same job order's
   * VeriFi job first (unique job_order_id), so the caller can return that one instead.
   */
  async transaction<T>(work: (tx: VerifiTx) => Promise<T>): Promise<T | null> {
    try {
      return await this.prisma.$transaction(work);
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  /** A serializable transaction (section 6.1); a serialization failure is a 409. */
  serializable<T>(work: (tx: VerifiTx) => Promise<T>) {
    return serializable(this.prisma, work);
  }

  create(tx: VerifiTx, job: NewJob) {
    const { requirements, ...data } = job;
    return tx.verifiJob.create({
      data: {
        ...data,
        updatedById: job.createdById,
        requirements: { create: requirements.map((r) => ({ ...r, snapshot: r.snapshot as unknown as Prisma.InputJsonValue })) },
      },
      select: { id: true },
    });
  }

  /** The Validation screen's filters; `status` aside, the tab counts use exactly the same ones. */
  private listWhere(f: Omit<JobListFilter, 'page'>): Prisma.VerifiJobWhereInput {
    return {
      AND: [
        tenant(f.tenantId),
        f.status === 'APPROVED' ? { status: 'APPROVED' } : f.status === 'IN_PROGRESS' ? { status: { in: ['IN_PROGRESS', 'RETAKE_REQUIRED'] } } : { status: { not: 'ASSIGNED' } },
        f.serviceType ? { installationType: f.serviceType } : {},
        f.technicianId ? { jobOrder: { dispatches: { some: assignedDispatch(f.technicianId) } } } : {},
        f.q ? { jobOrder: search(f.q) } : {},
      ],
    };
  }

  /** Jobs per status tab for the same search and filters, whichever tab is open (so switching tabs changes no count). */
  async listCounts(f: Omit<JobListFilter, 'page' | 'status'>) {
    const groups = await this.prisma.verifiJob.groupBy({ by: ['status'], where: this.listWhere(f), _count: true });
    const n = (...statuses: string[]) => groups.filter((g) => statuses.includes(g.status)).reduce((sum, g) => sum + g._count, 0);
    return { all: n('IN_PROGRESS', 'RETAKE_REQUIRED', 'APPROVED'), inProgress: n('IN_PROGRESS', 'RETAKE_REQUIRED'), approved: n('APPROVED') };
  }

  /** Started jobs (the Validation screen), newest change first. */
  async list(f: JobListFilter) {
    const where = this.listWhere(f);
    const [total, rows] = await Promise.all([
      this.prisma.verifiJob.count({ where }),
      this.prisma.verifiJob.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (f.page - 1) * JOBS_PAGE_SIZE,
        take: JOBS_PAGE_SIZE,
        select: {
          id: true,
          status: true,
          installationType: true,
          revision: true,
          approvedAt: true,
          updatedAt: true,
          jobOrder: {
            select: {
              id: true,
              joNumber: true,
              serviceStreet: true,
              serviceBarangay: true,
              serviceCity: true,
              serviceProvince: true,
              customer: { select: { firstName: true, lastName: true } },
            },
          },
        },
      }),
    ]);
    return { total, rows };
  }

  /** The job with its steps, active photos (with their latest check) and send-back decisions. */
  detail(id: string) {
    return this.prisma.verifiJob.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        jobOrderId: true,
        installationType: true,
        scenarios: true,
        activation: true,
        status: true,
        revision: true,
        approvedAt: true,
        // Change detection for polling clients (M11 in M12): a verdict changes a photo's updatedAt, not the job revision.
        updatedAt: true,
        requirements: { select: { code: true, minPhotos: true, optional: true, snapshot: true } },
        photos: {
          where: { active: true },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            category: true,
            status: true,
            capturedAt: true,
            latitude: true,
            longitude: true,
            locationAccuracy: true,
            createdAt: true,
            updatedAt: true,
            verifications: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { status: true, summary: true, suggestion: true, findings: true, createdAt: true },
            },
            // The reason an administrator gave when sending this photo back (no notifications: 0013 § 6).
            decisions: { orderBy: { createdAt: 'desc' }, take: 1, select: { reason: true, createdAt: true } },
          },
        },
        decisions: { orderBy: { createdAt: 'desc' }, select: { id: true, photoId: true, decision: true, reason: true, createdAt: true } },
      },
    });
  }

  /** What submit decides on (section 6.6), inside its serializable transaction. */
  async forSubmit(tx: VerifiTx, id: string) {
    const job = await tx.verifiJob.findUniqueOrThrow({
      where: { id },
      select: {
        status: true,
        revision: true,
        requirements: { select: { code: true, minPhotos: true, optional: true, snapshot: true } },
        photos: { where: { active: true }, select: { category: true, status: true, _count: { select: { decisions: true } } } },
      },
    });
    return {
      status: job.status,
      revision: job.revision,
      requirements: job.requirements.map((r) => ({ ...r, title: (r.snapshot as { title?: string }).title ?? r.code })),
      photos: job.photos.map((p) => ({ category: p.category, status: p.status, sentBack: p._count.decisions > 0 })),
    };
  }

  /** Loads what an edit needs, inside the transaction. */
  forEdit(tx: VerifiTx, id: string) {
    return tx.verifiJob.findUniqueOrThrow({ where: { id }, select: { id: true, tenantId: true, status: true, revision: true, installationType: true, scenarios: true, activation: true } });
  }

  /** Optimistic concurrency (section 6.1): applies only when the revision still matches, and bumps it. */
  async update(tx: VerifiTx, id: string, revision: number, actorId: string, data: Prisma.VerifiJobUncheckedUpdateManyInput) {
    const { count } = await tx.verifiJob.updateMany({ where: { id, revision }, data: { ...data, revision: { increment: 1 }, updatedById: actorId } });
    return count === 1;
  }

  setMinPhotos(tx: VerifiTx, jobId: string, code: string, minPhotos: number) {
    return tx.verifiJobRequirement.updateMany({ where: { jobId, code }, data: { minPhotos } });
  }

  /** Deactivates a step's photos (a supporting document no longer required). */
  deactivatePhotos(tx: VerifiTx, jobId: string, category: string, actorId: string) {
    return tx.verifiPhoto.updateMany({ where: { jobId, category, active: true }, data: { active: false, updatedById: actorId } });
  }

  /**
   * Sets the active photos of these steps back to PENDING, except the ones an administrator sent back, so the
   * verification worker (M7) checks them again. Not a retake: nothing is uploaded.
   */
  recheckPhotos(tx: VerifiTx, jobId: string, categories: string[], actorId: string) {
    return tx.verifiPhoto.updateMany({
      where: { jobId, category: { in: categories }, active: true, decisions: { none: {} } },
      data: { status: 'PENDING', nextCheckAt: null, checkAttempts: 0, updatedById: actorId },
    });
  }
}

// Customer name, address or JO number, as the old Validation search.
function search(q: string): Prisma.JobOrderWhereInput {
  const contains = { contains: q, mode: 'insensitive' as const };
  return {
    OR: [
      { joNumber: contains },
      { customer: { OR: [{ firstName: contains }, { lastName: contains }] } },
      { serviceStreet: contains },
      { serviceBarangay: contains },
      { serviceCity: contains },
    ],
  };
}
