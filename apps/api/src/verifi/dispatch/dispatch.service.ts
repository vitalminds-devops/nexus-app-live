import { Inject, Injectable } from '@nestjs/common';
import type { VerifiUser } from '../ports/current-user.port.js';
import { JOB_ORDERS_PORT, type JobOrdersPort } from '../ports/job-orders.port.js';
import type { ListDispatchesQuery } from './dispatch.dto.js';

@Injectable()
export class DispatchService {
  constructor(@Inject(JOB_ORDERS_PORT) private readonly jobOrders: JobOrdersPort) {}

  /** Technicians see the dispatches they lead or are a member of; admins see every team's. */
  list(user: VerifiUser, q: ListDispatchesQuery) {
    return this.jobOrders.listDispatches(user, user.role === 'TECHNICIAN' ? user.technicianId : null, q.date, q.page ?? 1);
  }
}
