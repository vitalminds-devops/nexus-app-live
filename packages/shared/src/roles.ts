// Must match `enum Role` in apps/api/prisma/schema.prisma (checked by a test in the API).
export const ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'SALES_SUPPORT',
  'SALES_AGENT',
  'DISPATCH',
  'BC_OFFICER',
  'TECHNICIAN',
  'INVENTORY_STAFF',
  'VIEWER',
] as const;

export type Role = (typeof ROLES)[number];

/** Roles a tenant admin can never restrict (0003), so a tenant cannot lock itself out. */
export const UNRESTRICTABLE_ROLES: readonly Role[] = ['SUPER_ADMIN', 'ADMIN'];
