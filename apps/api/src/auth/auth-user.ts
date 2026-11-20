import type { Role } from '@nexus/shared';

/** The caller, loaded from the DB on every request. Role and tenant never come from the token or the client. */
export interface AuthUser {
  id: string;
  tenantId: string | null;
  role: Role;
  mustChangePassword: boolean;
}
