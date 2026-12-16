import { permissionScope, type Role } from '@nexus/shared';
import type { VerifiRole } from '../ports/current-user.port.js';

/** The only place that maps Nexus roles to VeriFi roles (0013 § 7): `all` scope = ADMIN, `own` = TECHNICIAN. */
export function verifiRole(role: Role): VerifiRole | null {
  const scope = permissionScope(role, 'VERIFI', 'R');
  return scope === 'all' ? 'ADMIN' : scope === 'own' ? 'TECHNICIAN' : null;
}
