import { Inject, Injectable } from '@nestjs/common';
import { scenariosSchema, verifiJobTypes } from '@nexus/verifi-shared';
import { VerifiNotFound } from '../domain/errors.js';
import { jobRequirements } from '../domain/job-requirements.js';
import { AUDIT_PORT, type AuditPort } from '../ports/audit.port.js';
import type { VerifiUser } from '../ports/current-user.port.js';
import { JOB_ORDERS_PORT, type JobOrdersPort } from '../ports/job-orders.port.js';
import { JobsRepository } from './jobs.repository.js';

@Injectable()
export class JobsService {
  constructor(
    private readonly repo: JobsRepository,
    @Inject(JOB_ORDERS_PORT) private readonly jobOrders: JobOrdersPort,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
  ) {}

  /**
   * Opens a job order in VeriFi (section 6.2). Admins only look up an existing VeriFi job; an assigned technician
   * creates it the first time, with its requirement snapshot. Opening again returns the same job.
   */
  async open(jobOrderId: string, user: VerifiUser): Promise<{ id: string }> {
    const order = await this.jobOrders.find(user, jobOrderId);
    if (user.role === 'ADMIN') {
      const job = order && (await this.repo.findByJobOrder(user.tenantId, jobOrderId));
      if (!job) throw new VerifiNotFound('No technician has opened this job in VeriFi yet, so it has no SAR or photos to show.');
      return job;
    }
    // Only ACTIVATION and REPAIR job orders are verified (0013 § 10); anything else looks like an unknown job.
    if (
      !order ||
      !(verifiJobTypes as readonly string[]).includes(order.type) ||
      !user.technicianId ||
      !(await this.jobOrders.isAssigned(jobOrderId, user.technicianId))
    )
      throw new VerifiNotFound('Job not found.');

    const existing = await this.repo.findByJobOrder(order.tenantId, jobOrderId);
    if (existing) return existing;
    const scenarios = scenariosSchema.parse({});
    const created = await this.repo.transaction(async (tx) => {
      const job = await this.repo.create(tx, {
        tenantId: order.tenantId,
        jobOrderId,
        installationType: order.type,
        scenarios,
        createdById: user.id,
        requirements: jobRequirements(order.type, scenarios),
      });
      await this.audit.record(tx, {
        tenantId: order.tenantId,
        actorId: user.id,
        action: 'INVENTORY_JOB_LINKED',
        entity: 'verifi_job',
        entityId: job.id,
        data: { jobOrderId },
      });
      return job;
    });
    // Another request opened it first: return that job.
    return created ?? (await this.repo.findByJobOrder(order.tenantId, jobOrderId))!;
  }
}
