import { CALL_STATUSES, HOLD_REASONS, JOB_ORDER_STATUSES, JOB_ORDER_TYPES, KYC_KINDS, LEAD_STATUSES, ROLES, SALES_STEPS } from '@nexus/shared';
import { CallStatus, FileKind, HoldReason, JobOrderStatus, JobOrderType, LeadStatus, Role, SalesStep } from './generated/prisma/enums.js';

// CLAUDE.md: enums are defined once in packages/shared and as Prisma enums. This keeps the two equal.
describe('shared enums match the Prisma schema', () => {
  it.each([
    ['Role', ROLES, Role],
    ['JobOrderType', JOB_ORDER_TYPES, JobOrderType],
    ['JobOrderStatus', JOB_ORDER_STATUSES, JobOrderStatus],
    ['HoldReason', HOLD_REASONS, HoldReason],
    ['LeadStatus', LEAD_STATUSES, LeadStatus],
    ['SalesStep', SALES_STEPS, SalesStep],
    ['CallStatus', CALL_STATUSES, CallStatus],
  ])('%s', (_, shared, prisma) => {
    expect([...shared].sort()).toEqual(Object.values(prisma).sort());
  });

  // FileKind also holds non-KYC kinds as later phases add them.
  it('every KYC kind is a FileKind', () => {
    expect(Object.values(FileKind)).toEqual(expect.arrayContaining([...KYC_KINDS]));
  });
});
