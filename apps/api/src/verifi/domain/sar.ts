/** What VeriFi needs to know about a job order's Nexus SAR. */
export interface SarFacts {
  signedBy: { engineer: boolean; customer: boolean };
}

/** MISSING: none submitted. UNSIGNED: a signature is no longer on record. COMPLETED: submitted and signed by both. */
export type SarState = 'MISSING' | 'UNSIGNED' | 'COMPLETED';

export function sarState(sar: SarFacts | null): SarState {
  if (!sar) return 'MISSING';
  return sar.signedBy.engineer && sar.signedBy.customer ? 'COMPLETED' : 'UNSIGNED';
}

/** The submit condition (section 6.6, decision 0013 § 4): the Nexus SAR, completed and signed by both parties. */
export const sarSubmitBlocker = (sar: SarFacts | null) =>
  sarState(sar) === 'COMPLETED' ? null : 'Complete and sign the digital SAR before submission.';
