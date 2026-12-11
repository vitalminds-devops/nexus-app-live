// Must match the Prisma enums of the same names (checked by a test in the API). See 0002 and 0009.
import type { Role } from './roles.js';

export const JOB_ORDER_TYPES = [
  'ACTIVATION',
  'REPAIR',
  'MODEM_PULL_OUT',
  'SITE_TRANSFER',
  'RELOCATION',
  'VISIT',
  'REWIRING',
  'IPTV',
  'OSP',
] as const;
export type JobOrderType = (typeof JOB_ORDER_TYPES)[number];

export const JOB_ORDER_STATUSES = [
  'FOR_VERIFICATION',
  'FOR_VALIDATION',
  'FOR_CONFIRMATION',
  'BLACKLISTED',
  'FOR_DISPATCH',
  'DISPATCHED',
  'PENDING',
  'RESCHEDULED',
  'OVERSPAN',
  'FULL_NAP',
  'FOC_INSTALLED',
  'ACTIVATED',
  'RESOLVED',
  'CANCELLED',
] as const;
export type JobOrderStatus = (typeof JOB_ORDER_STATUSES)[number];

/** Where the job order came from (legacy `jo_source`). */
export const JOB_ORDER_SOURCES = ['INTERNAL', 'EXTERNAL_CLIENT', 'CONVERGE'] as const;
export type JobOrderSource = (typeof JOB_ORDER_SOURCES)[number];

export const HOLD_REASONS = ['FOR_COMPLIANCE', 'FOR_PAYMENT', 'FOR_CALLBACK', 'CUSTOMER_RESCHEDULED', 'UNREACHABLE'] as const;
export type HoldReason = (typeof HOLD_REASONS)[number];

/** Statuses each hold reason may be used with (0002). Mirrors the job_orders_hold_reason_status CHECK. */
export const HOLD_REASON_STATUSES: Record<HoldReason, readonly JobOrderStatus[]> = {
  FOR_COMPLIANCE: ['FOR_VERIFICATION', 'FOR_VALIDATION'],
  FOR_PAYMENT: ['FOR_CONFIRMATION'],
  FOR_CALLBACK: ['FOR_CONFIRMATION'],
  CUSTOMER_RESCHEDULED: ['FOR_CONFIRMATION'],
  UNREACHABLE: ['FOR_CONFIRMATION'],
};

export function canManageJobOrderHold(role: Role, reason: HoldReason): boolean {
  return role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'SALES_SUPPORT'
    || (role === 'BC_OFFICER' && reason !== 'FOR_COMPLIANCE');
}

/** Number prefix for new job orders: {PREFIX}-{YYYYMMDD}-{NNNN} (0009). */
export const JOB_ORDER_NUMBER_PREFIX: Record<JobOrderType, string> = {
  ACTIVATION: 'ACT',
  REPAIR: 'REP',
  MODEM_PULL_OUT: 'MPO',
  SITE_TRANSFER: 'STR',
  RELOCATION: 'REL',
  VISIT: 'VIS',
  REWIRING: 'RWR',
  IPTV: 'IPT',
  OSP: 'OSP',
};

/**
 * 0002: who may open a job order in each starting queue. A close deal (ACTIVATION without instant install) starts in
 * Sales; every other job order starts in Dispatch. The API enforces these; the web uses them to show the buttons.
 */
export const CREATE_SALES_ROLES: readonly Role[] = ['SUPER_ADMIN', 'ADMIN', 'SALES_SUPPORT', 'SALES_AGENT', 'BC_OFFICER'];
export const CREATE_DISPATCH_ROLES: readonly Role[] = ['SUPER_ADMIN', 'ADMIN', 'BC_OFFICER', 'DISPATCH'];
