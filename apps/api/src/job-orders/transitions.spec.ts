import { JOB_ORDER_STATUSES } from '@nexus/shared';
import { allowedTargets, findTransition, TRANSITIONS } from './transitions.js';

describe('transition table (0002)', () => {
  it('has at most one rule per (from, to, type family)', () => {
    const seen = new Set<string>();
    for (const r of TRANSITIONS) {
      for (const from of r.from) {
        for (const act of r.activation === undefined ? [true, false] : [r.activation]) {
          const key = `${from}>${r.to}>${act}`;
          expect(seen.has(key), key).toBe(false);
          seen.add(key);
        }
      }
    }
  });

  it('never leaves a terminal status except the CANCELLED reopen (Q0002-3)', () => {
    for (const s of ['BLACKLISTED', 'ACTIVATED', 'RESOLVED'] as const) {
      expect(TRANSITIONS.some((r) => r.from.includes(s))).toBe(false);
    }
    expect(allowedTargets({ status: 'CANCELLED', type: 'REPAIR' }, 'ADMIN')).toEqual([]);
    expect(allowedTargets({ status: 'CANCELLED', type: 'ACTIVATION' }, 'SALES_SUPPORT').map((t) => t.to)).toEqual(['FOR_VALIDATION']);
  });

  it('routes field returns of activations per Q0002-1/2 and drops FOC → CX (Q0002-4)', () => {
    const act = (status: (typeof JOB_ORDER_STATUSES)[number]) => allowedTargets({ status, type: 'ACTIVATION' }, 'ADMIN').map((t) => t.to);
    expect(act('RESCHEDULED')).toEqual(['FOR_CONFIRMATION']);
    expect(act('FULL_NAP')).toEqual(['FOR_VALIDATION']);
    expect(act('FOC_INSTALLED')).toEqual(['ACTIVATED']);
    expect(allowedTargets({ status: 'RESCHEDULED', type: 'REPAIR' }, 'ADMIN').map((t) => t.to)).toEqual(['FOR_DISPATCH']);
  });

  it('distinguishes invalid moves from forbidden ones', () => {
    expect(findTransition({ status: 'FOR_DISPATCH', type: 'REPAIR' }, 'ACTIVATED', 'DISPATCH')).toBe('invalid');
    expect(findTransition({ status: 'FOR_DISPATCH', type: 'REPAIR' }, 'DISPATCHED', 'SALES_SUPPORT')).toBe('forbidden');
    expect(findTransition({ status: 'DISPATCHED', type: 'REPAIR' }, 'RESOLVED', 'DISPATCH')).toMatchObject({ to: 'RESOLVED' });
    expect(findTransition({ status: 'DISPATCHED', type: 'ACTIVATION' }, 'RESOLVED', 'ADMIN')).toBe('invalid');
  });
});
