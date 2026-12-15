import { Inject, Injectable } from '@nestjs/common';
import { completedStatus, sarReady, sarReadyStatuses } from '@nexus/verifi-shared';
import { VerifiNotFound } from '../domain/errors.js';
import { JobsService } from '../jobs/jobs.service.js';
import type { VerifiUser } from '../ports/current-user.port.js';
import { JOB_ORDERS_PORT, type JobOrdersPort } from '../ports/job-orders.port.js';
import type { ListDispatchesQuery } from './dispatch.dto.js';

@Injectable()
export class DispatchService {
  constructor(
    @Inject(JOB_ORDERS_PORT) private readonly jobOrders: JobOrdersPort,
    private readonly jobs: JobsService,
  ) {}

  /** Technicians see the dispatches they lead or are a member of; admins see every team's. */
  list(user: VerifiUser, q: ListDispatchesQuery) {
    return this.jobOrders.listDispatches(user, user.role === 'TECHNICIAN' ? user.technicianId : null, q.date, q.page ?? 1);
  }

  /**
   * The job order's dispatch status as Dispatch set it in Nexus (decision 0013 § 15: Dispatch keeps outcomes; VeriFi
   * never sets it). Includes the VeriFi job and the installation details its technician saved, for Dispatch to apply.
   */
  async status(jobOrderId: string, user: VerifiUser) {
    const view = await this.jobOrders.dispatchStatus(user, jobOrderId);
    if (!view) throw new VerifiNotFound('Job not found.');
    if (user.role === 'TECHNICIAN' && !(user.technicianId && (await this.jobOrders.isAssigned(jobOrderId, user.technicianId))))
      throw new VerifiNotFound('Job not found.');
    return {
      jobOrderId,
      ...view,
      // The status Dispatch sets when the work is done: FOC Installed for an Activation, Resolved otherwise.
      expectedOutcome: completedStatus(view.type),
      completed: (sarReadyStatuses as readonly string[]).includes(view.status),
      sarReady: sarReady(view.status),
      setBy: 'DISPATCH' as const,
      verifiJob: await this.jobs.summaryForJobOrder(user.tenantId, jobOrderId),
    };
  }
}
