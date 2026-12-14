export const JOB_ORDERS_PORT = Symbol('JOB_ORDERS_PORT');
/** Nexus job orders and dispatches. Grows with the milestones that need it (M4 dispatch list, M8 status). */
export interface JobOrdersPort {
  /** Leader of one of the job order's dispatches, or a member. A driver alone doesn't count. */
  isAssigned(jobOrderId: string, technicianId: string): Promise<boolean>;
}
