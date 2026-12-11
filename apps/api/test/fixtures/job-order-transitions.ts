import type { JobOrderStatus, Role } from '@nexus/shared';

export interface ExpectedTransition {
  from: readonly JobOrderStatus[];
  to: JobOrderStatus;
  roles: readonly Role[];
  activation?: boolean;
}

// Transcribed from docs/decisions/0002-job-order-lifecycle.md. Creation is tested separately.
export const expectedTransitions: readonly ExpectedTransition[] = [
  { from: ['FOR_VERIFICATION'], to: 'FOR_VALIDATION', roles: ['SALES_SUPPORT'] },
  { from: ['FOR_VALIDATION'], to: 'FOR_VERIFICATION', roles: ['SALES_SUPPORT'] },
  { from: ['FOR_VALIDATION'], to: 'FOR_CONFIRMATION', roles: ['SALES_SUPPORT'] },
  { from: ['FOR_VALIDATION'], to: 'BLACKLISTED', roles: ['SALES_SUPPORT'] },
  { from: ['FOR_CONFIRMATION'], to: 'FOR_VALIDATION', roles: ['SALES_SUPPORT', 'BC_OFFICER'] },
  { from: ['FOR_CONFIRMATION'], to: 'FOR_DISPATCH', roles: ['SALES_SUPPORT', 'BC_OFFICER'] },
  { from: ['FOR_DISPATCH'], to: 'DISPATCHED', roles: ['DISPATCH'] },
  { from: ['DISPATCHED'], to: 'PENDING', roles: ['DISPATCH'] },
  { from: ['DISPATCHED'], to: 'OVERSPAN', roles: ['DISPATCH'] },
  { from: ['DISPATCHED'], to: 'RESCHEDULED', roles: ['DISPATCH'] },
  { from: ['DISPATCHED'], to: 'FULL_NAP', roles: ['DISPATCH'] },
  { from: ['DISPATCHED'], to: 'CANCELLED', roles: ['DISPATCH'] },
  { from: ['DISPATCHED'], to: 'FOC_INSTALLED', roles: ['DISPATCH'], activation: true },
  { from: ['DISPATCHED', 'FOC_INSTALLED'], to: 'ACTIVATED', roles: ['DISPATCH'], activation: true },
  { from: ['DISPATCHED'], to: 'RESOLVED', roles: ['DISPATCH'], activation: false },
  { from: ['PENDING', 'OVERSPAN'], to: 'FOR_DISPATCH', roles: ['DISPATCH'] },
  { from: ['RESCHEDULED'], to: 'FOR_DISPATCH', roles: ['DISPATCH'], activation: false },
  { from: ['RESCHEDULED'], to: 'FOR_CONFIRMATION', roles: ['SALES_SUPPORT', 'BC_OFFICER'], activation: true },
  { from: ['FULL_NAP'], to: 'FOR_DISPATCH', roles: ['DISPATCH'], activation: false },
  { from: ['FULL_NAP'], to: 'FOR_VALIDATION', roles: ['SALES_SUPPORT'], activation: true },
  { from: ['CANCELLED'], to: 'FOR_VALIDATION', roles: ['SALES_SUPPORT'], activation: true },
  { from: ['FOR_VERIFICATION', 'FOR_VALIDATION', 'FOR_CONFIRMATION'], to: 'CANCELLED', roles: ['SALES_SUPPORT'] },
];
