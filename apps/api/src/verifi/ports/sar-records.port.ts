import type { VerifiTx } from '../shared/verifi-tx.js';

export const SAR_RECORDS_PORT = Symbol('SAR_RECORDS_PORT');

/** The job order's Nexus SAR (decision 0013 § 4): VeriFi reads it, never writes or renders it. */
export interface SarRecord {
  id: string;
  number: string;
  /** The latest submitted revision; Nexus validates the form and both signatures on every submit. */
  revision: number;
  submittedAt: Date;
  /** Whether each signature file of that revision is still on record. */
  signedBy: { engineer: boolean; customer: boolean };
}

export interface SarRecordsPort {
  /** Null when no SAR was submitted for the job order (or it isn't in the caller's tenant). */
  find(tenantId: string | null, jobOrderId: string): Promise<SarRecord | null>;
  /** Many job orders' SARs in one query, by job order id; job orders without one are absent. */
  findMany(tenantId: string | null, jobOrderIds: string[]): Promise<Map<string, SarRecord>>;
  /**
   * The same, read inside `tx` with what it depends on share-locked (the job order row a SAR save locks, and the latest
   * revision's signature files), so a concurrent SAR save or signature removal can't slip in before `tx` commits.
   */
  findLocked(tx: VerifiTx, tenantId: string | null, jobOrderId: string): Promise<SarRecord | null>;
}
