import { requiredCount, type ActivationDetails, type Scenarios } from '@nexus/verifi-shared';

/** Statuses in which a technician may change site conditions or installation details (section 6.1). */
export const isEditable = (status: string) => status === 'IN_PROGRESS' || status === 'RETAKE_REQUIRED';

/** What a site-condition change does (section 6.5). */
export function scenarioEffects(before: Partial<Scenarios>, after: Scenarios) {
  return {
    supportingDocsMinPhotos: requiredCount({ code: 'SUPPORTING_DOCS', minPhotos: 0 }, after),
    // A faded stencil changes what the NAP_STENCIL photo must show, so its photos are checked again.
    recheckStencil: !!before.stencilUnreadable !== after.stencilUnreadable,
  };
}

const ACTIVATION_FIELDS = ['napPortId', 'napCode', 'portNumber', 'modemSerial', 'bundleBoxSerial'] as const;

/** True when the saved installation details differ from `after`; the modem serial and NAP photos are then checked again. */
export function activationChanged(before: Partial<ActivationDetails> | null, after: ActivationDetails) {
  return ACTIVATION_FIELDS.some((field) => (before?.[field] ?? null) !== (after[field] ?? null));
}
