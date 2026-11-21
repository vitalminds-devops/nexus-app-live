// Must match the Prisma enum of the same name (checked by a test in the API).

/** Contact attempt outcome. Legacy: Contacted, or Uncontacted with one of the reasons below. */
export const CALL_STATUSES = ['CONTACTED', 'BUSY_TONE', 'CBR', 'DROPPED_CALL', 'INCORRECT_NUMBER', 'PJR'] as const;
export type CallStatus = (typeof CALL_STATUSES)[number];
