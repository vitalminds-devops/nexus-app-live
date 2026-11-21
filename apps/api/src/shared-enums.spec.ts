import { HOLD_REASONS, JOB_ORDER_STATUSES, JOB_ORDER_TYPES, ROLES } from '@nexus/shared';
import { HoldReason, JobOrderStatus, JobOrderType, Role } from './generated/prisma/enums.js';

// CLAUDE.md: enums are defined once in packages/shared and as Prisma enums. This keeps the two equal.
describe('shared enums match the Prisma schema', () => {
  it.each([
    ['Role', ROLES, Role],
    ['JobOrderType', JOB_ORDER_TYPES, JobOrderType],
    ['JobOrderStatus', JOB_ORDER_STATUSES, JobOrderStatus],
    ['HoldReason', HOLD_REASONS, HoldReason],
  ])('%s', (_, shared, prisma) => {
    expect([...shared].sort()).toEqual(Object.values(prisma).sort());
  });
});
