import type { Role } from './roles.js';

/** Role × module matrix from docs/decisions/0003-roles-and-permissions.md. */
export const MODULES = [
  'TENANTS',
  'USERS',
  'JOB_ORDERS',
  'SALES',
  'KYC_FILES',
  'DISPATCH',
  'CONTACT_ATTEMPTS',
  'TECHNICIAN_PORTAL',
  'WAREHOUSE',
  'USAGE',
  'TERMINATED_SUBSCRIBERS',
  'BUSINESS_CENTER',
  'COLLECTIONS',
  'NETWORK',
  'REPORTS',
  'SETTINGS',
  'VERIFI',
] as const;

export type Module = (typeof MODULES)[number];

/** R = read, C = create, U = update, A = approve. */
export type Action = 'R' | 'C' | 'U' | 'A';

/** `all` = every row in the caller's tenant; `own` = rows the caller created or is assigned to. */
export type Scope = 'all' | 'own';

// Cell syntax: space-separated tokens; a token is action letters, optionally `:own`. E.g. 'R:own C U:own'.
// A missing role means no access. Sub-rules noted in 0003 (e.g. BC_OFFICER confirms only) are enforced by the module's service.
const MATRIX: Record<Module, Partial<Record<Role, string>>> = {
  TENANTS: { SUPER_ADMIN: 'RCU', ADMIN: 'R:own U:own' },
  USERS: {
    SUPER_ADMIN: 'RCU',
    ADMIN: 'RCU',
    SALES_SUPPORT: 'R:own',
    SALES_AGENT: 'R:own',
    DISPATCH: 'R:own',
    BC_OFFICER: 'R:own',
    TECHNICIAN: 'R:own',
    INVENTORY_STAFF: 'R:own',
    VIEWER: 'R:own',
  },
  JOB_ORDERS: {
    SUPER_ADMIN: 'RCUA',
    ADMIN: 'RCUA',
    SALES_SUPPORT: 'RCU',
    SALES_AGENT: 'R:own C',
    DISPATCH: 'RCU',
    BC_OFFICER: 'RCU',
    TECHNICIAN: 'R:own',
    INVENTORY_STAFF: 'R',
    VIEWER: 'R',
  },
  SALES: {
    SUPER_ADMIN: 'RCUA',
    ADMIN: 'RCUA',
    SALES_SUPPORT: 'RCUA',
    SALES_AGENT: 'R:own C U:own',
    DISPATCH: 'R:own C',
    BC_OFFICER: 'RCUA',
    VIEWER: 'R',
  },
  KYC_FILES: {
    SUPER_ADMIN: 'RCU',
    ADMIN: 'RCU',
    SALES_SUPPORT: 'RCU',
    SALES_AGENT: 'R:own C',
    DISPATCH: 'R',
    BC_OFFICER: 'RC',
  },
  DISPATCH: {
    SUPER_ADMIN: 'RCU',
    ADMIN: 'RCU',
    SALES_SUPPORT: 'R',
    DISPATCH: 'RCU',
    BC_OFFICER: 'R',
    TECHNICIAN: 'R:own',
    INVENTORY_STAFF: 'R',
    VIEWER: 'R',
  },
  CONTACT_ATTEMPTS: {
    SUPER_ADMIN: 'RCU',
    ADMIN: 'RCU',
    SALES_SUPPORT: 'R',
    DISPATCH: 'RC',
    BC_OFFICER: 'RC',
    VIEWER: 'R',
  },
  TECHNICIAN_PORTAL: {
    SUPER_ADMIN: 'R',
    ADMIN: 'R',
    DISPATCH: 'R',
    TECHNICIAN: 'R:own C U:own',
    INVENTORY_STAFF: 'R',
  },
  WAREHOUSE: { SUPER_ADMIN: 'RCU', ADMIN: 'RCU', DISPATCH: 'R', INVENTORY_STAFF: 'RCU', VIEWER: 'R' },
  USAGE: { SUPER_ADMIN: 'RCU', ADMIN: 'RCU', DISPATCH: 'RCU', INVENTORY_STAFF: 'RCU', VIEWER: 'R' },
  TERMINATED_SUBSCRIBERS: { SUPER_ADMIN: 'RCU', ADMIN: 'RCU', BC_OFFICER: 'RC', INVENTORY_STAFF: 'RC', VIEWER: 'R' },
  BUSINESS_CENTER: {
    SUPER_ADMIN: 'RCU',
    ADMIN: 'RCU',
    SALES_SUPPORT: 'R',
    DISPATCH: 'RC',
    BC_OFFICER: 'RCU',
    VIEWER: 'R',
  },
  COLLECTIONS: { SUPER_ADMIN: 'RCUA', ADMIN: 'RCUA', BC_OFFICER: 'RCUA', VIEWER: 'R' },
  NETWORK: {
    SUPER_ADMIN: 'RCU',
    ADMIN: 'RCU',
    SALES_SUPPORT: 'RCU',
    DISPATCH: 'RCU',
    BC_OFFICER: 'RCU',
    VIEWER: 'R',
  },
  REPORTS: {
    SUPER_ADMIN: 'R',
    ADMIN: 'R',
    SALES_SUPPORT: 'R',
    SALES_AGENT: 'R:own',
    DISPATCH: 'R',
    BC_OFFICER: 'R',
    INVENTORY_STAFF: 'R',
    VIEWER: 'R',
  },
  SETTINGS: { SUPER_ADMIN: 'RCU', ADMIN: 'RCU', SALES_SUPPORT: 'RC' },
  // Photo verification (0013 § 7). `all` readers are VeriFi admins (review, send back = A); `own` is a technician's assigned jobs.
  VERIFI: { SUPER_ADMIN: 'RA', ADMIN: 'RA', DISPATCH: 'RA', TECHNICIAN: 'R:own C:own U:own' },
};

/** The scope a role has for an action on a module, from the static matrix. `null` = denied. */
export function permissionScope(role: Role, module: Module, action: Action): Scope | null {
  const cell = MATRIX[module][role];
  if (!cell) return null;
  for (const token of cell.split(' ')) {
    const [letters, scope] = token.split(':');
    if (letters.includes(action)) return scope === 'own' ? 'own' : 'all';
  }
  return null;
}
