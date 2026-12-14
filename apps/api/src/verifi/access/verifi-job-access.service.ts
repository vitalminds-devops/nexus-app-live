import { Inject, Injectable } from '@nestjs/common';
import { VerifiNotFound } from '../domain/errors.js';
import type { VerifiUser } from '../ports/current-user.port.js';
import { JOB_ORDERS_PORT, type JobOrdersPort } from '../ports/job-orders.port.js';
import { VerifiAccessRepository, type AccessibleJob } from './verifi-access.repository.js';

/**
 * `accessibleJob` of the old app, for a job, photo or SAR id. Another tenant's id, another team's job and an
 * unknown id all answer 404 "Job not found." (never 403), so ids don't leak.
 */
@Injectable()
export class VerifiJobAccessService {
  constructor(
    private readonly repo: VerifiAccessRepository,
    @Inject(JOB_ORDERS_PORT) private readonly jobOrders: JobOrdersPort,
  ) {}

  async accessibleJob(id: string, user: VerifiUser) {
    return this.check(await this.repo.job(user, id), user);
  }

  async accessiblePhoto(photoId: string, user: VerifiUser) {
    return this.check(await this.repo.jobOfPhoto(user, photoId), user);
  }

  /** `sarId` is the Nexus SAR's id (service_acceptance_reports.id). */
  async accessibleSar(sarId: string, user: VerifiUser) {
    return this.check(await this.repo.jobOfSar(user, sarId), user);
  }

  private async check(job: AccessibleJob | null, user: VerifiUser) {
    if (!job) throw new VerifiNotFound('Job not found.');
    if (user.role === 'TECHNICIAN') {
      const assigned = !!user.technicianId && (await this.jobOrders.isAssigned(job.jobOrderId, user.technicianId));
      if (!assigned) throw new VerifiNotFound('Job not found.');
    }
    return job;
  }
}
