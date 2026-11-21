// Collections (Phase 6). See docs/audit/crm/WORKFLOWS.md § 5.

/** Expanded withholding tax rates (%) a payment may carry; none = no EWT. */
export const EWT_RATES = [2, 7] as const;
export type EwtRate = (typeof EWT_RATES)[number];
