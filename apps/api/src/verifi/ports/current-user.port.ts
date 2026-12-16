export type VerifiRole = 'ADMIN' | 'TECHNICIAN';

export interface VerifiUser {
  id: string;
  tenantId: string | null;
  name: string;
  role: VerifiRole;
  /** Null for an ADMIN; a TECHNICIAN without one is refused. */
  technicianId: string | null;
}

export const CURRENT_USER_PORT = Symbol('CURRENT_USER_PORT');
export interface CurrentUserPort {
  /** The caller as a VeriFi user, or null when they have no VeriFi access. */
  resolve(userId: string): Promise<VerifiUser | null>;
}
