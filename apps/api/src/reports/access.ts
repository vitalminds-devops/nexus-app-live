import { permissionScope, type Module, type Scope } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * The caller's read scope on a module for reports and dashboards: the 0003 matrix, then the tenant's role
 * restrictions, as the guard does for routes. Reports reach into other modules' data, so the route's own
 * @Permission (REPORTS) is not enough. `null` = no access.
 */
export async function readScope(prisma: PrismaService, user: AuthUser, module: Module): Promise<Scope | null> {
  const scope = permissionScope(user.role, module, 'R');
  if (!scope || !user.tenantId) return scope;
  const restricted = await prisma.roleModuleRestriction.findUnique({
    where: { tenantId_role_module: { tenantId: user.tenantId, role: user.role, module } },
  });
  return restricted ? null : scope;
}
