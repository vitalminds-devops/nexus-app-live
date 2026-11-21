import type { CommunicationStatus, ServiceType } from '@nexus/shared';

export interface ConcernRule {
  technicalActionIds: string[];
  nonTechnicalActionIds: string[];
}
export interface ActionRule {
  id: string;
  forcesJobOrder: boolean;
}

/**
 * Inbound validation matrix (docs/audit/crm/WORKFLOWS.md § 3.1), with the concern/action lists as tenant data.
 * Returns the reason a combination is invalid, or null.
 */
export function communicationError(
  serviceType: ServiceType,
  status: CommunicationStatus,
  concern: ConcernRule,
  action: ActionRule | null,
): string | null {
  if (serviceType === 'TECHNICAL') {
    if (!action) return 'A technical log needs an action';
    if (concern.technicalActionIds.length && !concern.technicalActionIds.includes(action.id)) return 'Action not allowed for this concern';
  }
  if (serviceType === 'NON_TECHNICAL' && concern.nonTechnicalActionIds.length) {
    if (!action || !concern.nonTechnicalActionIds.includes(action.id)) return 'Action not allowed for this concern';
  }
  if (action?.forcesJobOrder && status !== 'FOR_JO') return 'This action opens a job order: status must be FOR_JO';
  return null;
}
