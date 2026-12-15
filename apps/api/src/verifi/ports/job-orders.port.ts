import type { VerifiUser } from './current-user.port.js';

export const JOB_ORDERS_PORT = Symbol('JOB_ORDERS_PORT');

export const DISPATCH_PAGE_SIZE = 15;

/** One dispatch of the list (section 6.2), with the linked VeriFi job and Nexus SAR, if any. */
export interface DispatchRow {
  dispatchId: string;
  /** Business day, YYYY-MM-DD. */
  dispatchDate: string;
  sequence: number | null;
  /** The dispatch's outcome, or DISPATCHED while it is still open. */
  dispatchStatus: string;
  jobOrder: { id: string; joNumber: string; type: string; status: string; customerName: string; address: string };
  leader: string | null;
  members: string[];
  /** Revision and updatedAt let a polling client tell when the job changed. */
  verifiJob: { id: string; status: string; revision: number; updatedAt: Date } | null;
  sar: { id: string; number: string } | null;
}

export interface DispatchPage {
  date: string;
  page: number;
  pageSize: number;
  total: number;
  rows: DispatchRow[];
}

/** The job order fields the job page shows (section 7), read from Nexus every time, never stored in VeriFi. */
export interface JobOrderDetails {
  joNumber: string;
  type: string;
  status: string;
  customerName: string;
  address: string;
  plan: string | null;
  /** The plan's download speed; 0 when not recorded (decision 0013 § 12). */
  planMbps: number;
  napCode: string | null;
  portNumber: number | null;
  modemSerial: string | null;
  bundleBoxSerial: string | null;
  remarks: string | null;
  /** The latest dispatch's crew. */
  leader: string | null;
  members: string[];
}

export interface VerificationFacts {
  napCode: string;
  portNumber: string;
  modemSerial: string;
  planMbps: number;
}

/** A job order's status as Dispatch set it in Nexus, with its latest dispatch (decision 0013 § 15: Dispatch keeps outcomes). */
export interface DispatchStatusView {
  type: string;
  status: string;
  completedAt: Date | null;
  remarks: string | null;
  latestDispatch: { dispatchDate: string; statusAtEnd: string | null; endedAt: Date | null; remarks: string | null } | null;
}

/** Nexus job orders and dispatches, always within the caller's tenant. */
export interface JobOrdersPort {
  /** Null when the job order doesn't exist in the caller's tenant (or is deleted). */
  find(user: VerifiUser, jobOrderId: string): Promise<{ id: string; tenantId: string; type: string } | null>;
  /** Null when the job order doesn't exist in the caller's tenant (or is deleted). */
  details(user: VerifiUser, jobOrderId: string): Promise<JobOrderDetails | null>;
  /** Null when the job order doesn't exist in the caller's tenant (or is deleted). Read-only: VeriFi never sets it. */
  dispatchStatus(user: VerifiUser, jobOrderId: string): Promise<DispatchStatusView | null>;
  /** `technicianId` null lists every team's dispatches (admins). `date` defaults to today in the tenant's timezone. */
  listDispatches(user: VerifiUser, technicianId: string | null, date: string | undefined, page: number): Promise<DispatchPage>;
  /**
   * What a photo is checked against, read when it is verified (section 6.4 step 3): the job order's current NAP code
   * (installed wins over planned), port, modem serial and plan speed. Null when the job order is gone.
   */
  verificationFacts(tenantId: string, jobOrderId: string): Promise<VerificationFacts | null>;
  /** The same values for many job orders at once, by job order id (the worker's re-check of changed job orders). */
  verificationFactsMany(jobOrderIds: string[]): Promise<Map<string, VerificationFacts>>;
  /** Leader of one of the job order's dispatches, or a member. A driver alone doesn't count. */
  isAssigned(jobOrderId: string, technicianId: string): Promise<boolean>;
}
