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

const SAR_BLOCKER: Record<Exclude<SarState, 'COMPLETED'>, string> = {
  MISSING: 'Complete and sign the digital SAR before submission.',
  UNSIGNED: 'The SAR is missing a signature. Correct the SAR and have both parties sign it again before submission.',
};

/** The submit condition (section 6.6, decision 0013 § 4): the Nexus SAR, completed and signed by both parties. */
export function sarSubmitBlocker(sar: SarFacts | null) {
  const state = sarState(sar);
  return state === 'COMPLETED' ? null : SAR_BLOCKER[state];
}
