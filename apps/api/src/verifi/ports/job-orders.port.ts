import type { VerifiUser } from './current-user.port.js';

export const JOB_ORDERS_PORT = Symbol('JOB_ORDERS_PORT');
/** Nexus job orders and dispatches. `find` returns null for "not found" and throws VerifiUnavailable on an outage. */
export interface JobOrdersPort {
  find(user: VerifiUser, jobOrderId: string): Promise<unknown>;
  /** technicianId null = every team (admin). Sections 6.2 and A17. */
  listDispatches(user: VerifiUser, technicianId: string | null, date: string, page: number): Promise<unknown[]>;
  /** Leader of one of the job order's dispatches, or a member. A driver alone doesn't count. */
  isAssigned(jobOrderId: string, technicianId: string): Promise<boolean>;
  setDispatchStatus(user: VerifiUser, jobOrderId: string, input: unknown): Promise<void>;
}
