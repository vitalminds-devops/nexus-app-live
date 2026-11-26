import type { JobOrderStatus, Role } from '@nexus/shared';
import type { JobOrder, QualityEvaluation } from '../generated/prisma/client.js';
import type { CrewInput } from './dispatches.js';

/** Fields a caller may send with a transition. Which ones are required depends on the rule. Crew fields apply to DISPATCHED. */
export interface TransitionInput extends CrewInput {
  note?: string;
  installationSchedule?: Date;
  dispatchedAt?: Date;
  completedAt?: Date;
  activatedAt?: Date;
  napCode?: string;
  napPortNumber?: number;
  modemSerialNumber?: string;
  bundleBoxSerialNumber?: string;
  convergeJoNumber?: string;
  accountNumber?: string;
  orderNumber?: string;
  planId?: string;
  qualityEvaluation?: QualityEvaluation;
  qualityItems?: string[];
}

export interface TransitionEffect {
  jobOrder: Partial<JobOrder>;
  /** Fields to write on the customer in the same transaction. */
  customer?: { accountNumber?: string; orderNumber?: string; status?: 'ACTIVE'; province?: string | null; city?: string | null; barangay?: string | null; street?: string | null; provinceCode?: string | null; cityCode?: string | null; barangayCode?: string | null };
}

export interface TransitionRule {
  from: readonly JobOrderStatus[];
  to: JobOrderStatus;
  /** Roles besides ADMIN and SUPER_ADMIN, who may perform every transition (0002). */
  roles: readonly Role[];
  /** true = ACTIVATION only, false = every type except ACTIVATION, undefined = any type. */
  activation?: boolean;
  requires?: readonly (keyof TransitionInput)[];
  effect?: (jo: JobOrder, input: TransitionInput, actorId: string, now: Date) => TransitionEffect;
}

const SALES_STAGES = ['FOR_VERIFICATION', 'FOR_VALIDATION', 'FOR_CONFIRMATION'] as const;
const set = (jobOrder: Partial<JobOrder>, customer?: TransitionEffect['customer']): TransitionEffect => ({ jobOrder, customer });

/** The 0002 transition table. The only copy: the web asks GET /job-orders/:id/transitions. */
export const TRANSITIONS: readonly TransitionRule[] = [
  // Sales pipeline
  {
    from: ['FOR_VERIFICATION'],
    to: 'FOR_VALIDATION',
    roles: ['SALES_SUPPORT'],
    effect: (_, __, by, now) => set({ verifiedById: by, verifiedAt: now }),
  },
  {
    from: ['FOR_VALIDATION'],
    to: 'FOR_VERIFICATION',
    roles: ['SALES_SUPPORT'],
    requires: ['note'],
    effect: () => set({ verifiedById: null, verifiedAt: null }),
  },
  {
    from: ['FOR_VALIDATION'],
    to: 'FOR_CONFIRMATION',
    roles: ['SALES_SUPPORT'],
    effect: (_, __, by, now) => set({ validatedById: by, validatedAt: now }),
  },
  { from: ['FOR_VALIDATION'], to: 'BLACKLISTED', roles: ['SALES_SUPPORT'], requires: ['note'] },
  {
    from: ['FOR_CONFIRMATION'],
    to: 'FOR_VALIDATION',
    roles: ['SALES_SUPPORT', 'BC_OFFICER'],
    requires: ['note'],
    effect: () => set({ validatedById: null, validatedAt: null }),
  },
  {
    from: ['FOR_CONFIRMATION'],
    to: 'FOR_DISPATCH',
    roles: ['SALES_SUPPORT', 'BC_OFFICER'],
    effect: (jo, input, by, now) => {
      if (!jo.instantInstall && !input.installationSchedule && !jo.installationSchedule) {
        throw new TransitionError('installationSchedule is required');
      }
      return set({
        confirmedById: by,
        confirmedAt: now,
        installationSchedule: input.installationSchedule ?? jo.installationSchedule,
      });
    },
  },
  { from: SALES_STAGES, to: 'CANCELLED', roles: ['SALES_SUPPORT'], requires: ['note'] },

  // Dispatch and field results
  {
    from: ['FOR_DISPATCH'],
    to: 'DISPATCHED',
    roles: ['DISPATCH'],
    effect: (_, input, __, now) => set({ dispatchedAt: input.dispatchedAt ?? now }),
  },
  {
    from: ['DISPATCHED'],
    to: 'PENDING',
    roles: ['DISPATCH'],
    requires: ['completedAt'],
    effect: (jo, i) => set({ completedAt: after(jo.dispatchedAt, i.completedAt!, 'completedAt') }),
  },
  {
    from: ['DISPATCHED'],
    to: 'OVERSPAN',
    roles: ['DISPATCH'],
    requires: ['completedAt'],
    effect: (jo, i) => set({ completedAt: after(jo.dispatchedAt, i.completedAt!, 'completedAt') }),
  },
  { from: ['DISPATCHED'], to: 'RESCHEDULED', roles: ['DISPATCH'], requires: ['note'] },
  {
    from: ['DISPATCHED'],
    to: 'FULL_NAP',
    roles: ['DISPATCH'],
    requires: ['napCode', 'completedAt'],
    effect: (jo, i) => set({ napCode: i.napCode, completedAt: after(jo.dispatchedAt, i.completedAt!, 'completedAt') }),
  },
  {
    from: ['DISPATCHED'],
    to: 'CANCELLED',
    roles: ['DISPATCH'],
    requires: ['note', 'completedAt'],
    effect: (jo, i) => set({ completedAt: after(jo.dispatchedAt, i.completedAt!, 'completedAt') }),
  },
  {
    from: ['DISPATCHED'],
    to: 'FOC_INSTALLED',
    roles: ['DISPATCH'],
    activation: true,
    requires: ['completedAt', 'planId', 'qualityEvaluation'],
    effect: (jo, i) => {
      const items = i.qualityItems ?? [];
      if (i.qualityEvaluation === 'SUBSTANDARD' && !items.length) throw new TransitionError('qualityItems is required for a substandard evaluation');
      return set({
        completedAt: after(jo.dispatchedAt, i.completedAt!, 'completedAt'),
        planId: i.planId,
        qualityEvaluation: i.qualityEvaluation,
        qualityItems: i.qualityEvaluation === 'SUBSTANDARD' ? items : [],
      });
    },
  },
  {
    from: ['DISPATCHED', 'FOC_INSTALLED'],
    to: 'ACTIVATED',
    roles: ['DISPATCH'],
    activation: true,
    requires: ['napCode', 'napPortNumber', 'modemSerialNumber', 'bundleBoxSerialNumber', 'activatedAt', 'convergeJoNumber', 'accountNumber', 'orderNumber'],
    effect: (jo, i) => {
      const completedAt = i.completedAt ?? jo.completedAt;
      if (!completedAt) throw new TransitionError('completedAt is required');
      // 0002: JO ≤ dispatch ≤ completion ≤ activation.
      after(jo.joAt, jo.dispatchedAt ?? jo.joAt, 'dispatchedAt');
      after(jo.dispatchedAt ?? jo.joAt, completedAt, 'completedAt');
      after(completedAt, i.activatedAt!, 'activatedAt');
      return set(
        {
          napCode: i.napCode,
          napPortNumber: i.napPortNumber,
          modemSerialNumber: i.modemSerialNumber,
          bundleBoxSerialNumber: i.bundleBoxSerialNumber,
          convergeJoNumber: i.convergeJoNumber,
          completedAt,
          activatedAt: i.activatedAt,
        },
        { accountNumber: i.accountNumber, orderNumber: i.orderNumber, status: 'ACTIVE' },
      );
    },
  },
  {
    from: ['DISPATCHED'],
    to: 'RESOLVED',
    roles: ['DISPATCH'],
    activation: false,
    requires: ['accountNumber'],
    effect: (jo, i, _, now) =>
      set(
        { completedAt: i.completedAt ?? jo.completedAt ?? now },
        {
          accountNumber: i.accountNumber,
          // A site transfer moves the customer to the job order's service address.
          ...(jo.type === 'SITE_TRANSFER'
            ? {
                province: jo.serviceProvince,
                city: jo.serviceCity,
                barangay: jo.serviceBarangay,
                street: jo.serviceStreet,
                provinceCode: jo.serviceProvinceCode,
                cityCode: jo.serviceCityCode,
                barangayCode: jo.serviceBarangayCode,
              }
            : {}),
        },
      ),
  },

  // Back into a queue for another attempt. Dates of the failed attempt live in the status history.
  ...(['PENDING', 'OVERSPAN'] as const).map(
    (from): TransitionRule => ({
      from: [from],
      to: 'FOR_DISPATCH',
      roles: ['DISPATCH'],
      requires: ['installationSchedule'],
      effect: (_, i) => set({ installationSchedule: i.installationSchedule, dispatchedAt: null, completedAt: null }),
    }),
  ),
  {
    from: ['RESCHEDULED'],
    to: 'FOR_DISPATCH',
    roles: ['DISPATCH'],
    activation: false,
    requires: ['installationSchedule'],
    effect: (_, i) => set({ installationSchedule: i.installationSchedule, dispatchedAt: null, completedAt: null }),
  },
  {
    from: ['RESCHEDULED'],
    to: 'FOR_CONFIRMATION',
    roles: ['SALES_SUPPORT', 'BC_OFFICER'],
    activation: true,
    effect: () => set({ confirmedById: null, confirmedAt: null, dispatchedAt: null, completedAt: null }),
  },
  {
    from: ['FULL_NAP'],
    to: 'FOR_DISPATCH',
    roles: ['DISPATCH'],
    activation: false,
    effect: () => set({ dispatchedAt: null, completedAt: null }),
  },
  {
    from: ['FULL_NAP'],
    to: 'FOR_VALIDATION',
    roles: ['SALES_SUPPORT'],
    activation: true,
    effect: () =>
      set({ validatedById: null, validatedAt: null, confirmedById: null, confirmedAt: null, dispatchedAt: null, completedAt: null }),
  },
  {
    from: ['CANCELLED'],
    to: 'FOR_VALIDATION',
    roles: ['SALES_SUPPORT'],
    activation: true,
    requires: ['note'],
    effect: () =>
      set({ validatedById: null, validatedAt: null, confirmedById: null, confirmedAt: null, dispatchedAt: null, completedAt: null }),
  },
];

export class TransitionError extends Error {}

const ALWAYS_ALLOWED: readonly Role[] = ['SUPER_ADMIN', 'ADMIN'];

/** The rule for this move, or why there is none: 'invalid' (409) or 'forbidden' (403). */
export function findTransition(jo: Pick<JobOrder, 'status' | 'type'>, to: JobOrderStatus, role: Role): TransitionRule | 'invalid' | 'forbidden' {
  const rule = TRANSITIONS.find(
    (r) =>
      r.to === to &&
      r.from.includes(jo.status) &&
      (r.activation === undefined || r.activation === (jo.type === 'ACTIVATION')),
  );
  if (!rule) return 'invalid';
  return ALWAYS_ALLOWED.includes(role) || rule.roles.includes(role) ? rule : 'forbidden';
}

/** Next statuses this role may move the job order to. */
export function allowedTargets(jo: Pick<JobOrder, 'status' | 'type'>, role: Role) {
  return TRANSITIONS.filter((r) => findTransition(jo, r.to, role) === r).map((r) => ({
    to: r.to,
    requires: r.requires ?? [],
  }));
}

function after(earlier: Date | null, later: Date, field: string): Date {
  if (earlier && later < earlier) throw new TransitionError(`${field} cannot be earlier than the previous step`);
  return later;
}
