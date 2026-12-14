import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { RequirementSnapshot } from '../domain/job-requirements.js';

/** An open transaction, passed back to this repository and to ports (AuditPort). */
export type VerifiTx = Prisma.TransactionClient;

export interface NewJob {
  tenantId: string;
  jobOrderId: string;
  installationType: string;
  scenarios: Record<string, boolean>;
  createdById: string;
  requirements: { code: string; minPhotos: number; optional: boolean; snapshot: RequirementSnapshot }[];
}

/** verifi_jobs and their requirement snapshots. */
@Injectable()
export class JobsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The VeriFi job of a job order, within the caller's tenant (null tenant = Super Administrator). */
  findByJobOrder(tenantId: string | null, jobOrderId: string) {
    return this.prisma.verifiJob.findFirst({ where: { jobOrderId, ...(tenantId ? { tenantId } : {}) }, select: { id: true } });
  }

  /**
   * Runs `work` in one transaction. Resolves null when another request created the same job order's
   * VeriFi job first (unique job_order_id), so the caller can return that one instead.
   */
  async transaction<T>(work: (tx: VerifiTx) => Promise<T>): Promise<T | null> {
    try {
      return await this.prisma.$transaction(work);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return null;
      throw e;
    }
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
}
