import type { Role as VerifiRole } from '@nexus/verifi-shared';

export type { VerifiRole };

export interface VerifiUser {
  id: string;
  /** Null only for a Super Administrator, who works across tenants. */
  tenantId: string | null;
  name: string;
  role: VerifiRole;
  /** The user's own id for a TECHNICIAN (Nexus technicians are users); null for an ADMIN. */
  technicianId: string | null;
}

export const CURRENT_USER_PORT = Symbol('CURRENT_USER_PORT');
export interface CurrentUserPort {
  /** The caller as a VeriFi user, or null when they have no VeriFi access. */
  resolve(userId: string): Promise<VerifiUser | null>;
}
