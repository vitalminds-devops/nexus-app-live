import type { JobOrderStatus } from './job-orders.js';

// Warehouse enums, equal to the Prisma enums (apps/api/src/shared-enums.spec.ts), and the serial paste parser.
export const MATERIAL_KINDS = ['SERIALIZED', 'REEL', 'BULK'] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

export const LOCATION_TYPES = ['WAREHOUSE', 'CREW', 'OTHER'] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];

export const SERIAL_STATUSES = ['GOOD', 'INSTALLED', 'DEFECTIVE', 'PULLED_OUT', 'TERMINATED'] as const;
export type SerialStatus = (typeof SERIAL_STATUSES)[number];

export const MOVEMENT_TYPES = [
  'DELIVERY',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'USAGE',
  'USAGE_REVERSAL',
  'PULL_OUT',
  'TERMINATION',
  'ADJUSTMENT',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/** Stock correction kinds (0015): a bulk count, a serial written off or found, a reel's remaining meters set. */
export const ADJUSTMENT_KINDS = ['COUNT', 'SERIAL_WRITE_OFF', 'SERIAL_FOUND', 'REEL_SET'] as const;
export type AdjustmentKind = (typeof ADJUSTMENT_KINDS)[number];

export const WRITE_OFF_REASONS = ['LOST', 'DAMAGED', 'OTHER'] as const;
export type WriteOffReason = (typeof WRITE_OFF_REASONS)[number];

/** Job order statuses that materials can be encoded in (Inventory W7): after the install or the fix. */
export const USAGE_STATUSES = ['FOC_INSTALLED', 'ACTIVATED', 'RESOLVED'] as const satisfies readonly JobOrderStatus[];

export const TRANSFER_REJECT_REASONS = ['NOT_FOUND', 'WRONG_LOCATION', 'NOT_GOOD'] as const;
export type TransferRejectReason = (typeof TRANSFER_REJECT_REASONS)[number];

export interface TransferRejection {
  value: string;
  reason: TransferRejectReason;
  locationId?: string;
}

/** One serial per line, optional MAC after a tab, comma or spaces. Duplicates are kept for the caller to flag. */
export function parseSerialLines(text: string): { serialNo: string; macAddress?: string }[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [serialNo, macAddress] = l.split(/[\t,\s]+/);
      return macAddress ? { serialNo, macAddress } : { serialNo };
    });
}
