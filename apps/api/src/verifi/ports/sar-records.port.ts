export const SAR_RECORDS_PORT = Symbol('SAR_RECORDS_PORT');
/** The job order's SAR in Nexus (section 6.9, A16). `read` resolves null when there is none yet. */
export interface SarRecordsPort {
  read(jobOrderId: string): Promise<unknown>;
  write(jobOrderId: string, sar: unknown, actorId: string): Promise<void>;
}
