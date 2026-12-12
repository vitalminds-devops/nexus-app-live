import { applyDecorators, createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { permissionScope, ROLES as ALL_ROLES, type Action, type Module, type Role } from '@nexus/shared';
import type { AuthUser } from './auth-user.js';

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';
export const PERMISSION = 'permission';
export const ALLOW_PASSWORD_CHANGE_PENDING = 'allowPasswordChangePending';

export interface RequiredPermission {
  module: Module;
  action: Action;
}

/** Skips authentication. Every public endpoint must say so explicitly. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Roles allowed to call the handler. A handler with neither @Roles() nor @Public() is denied. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

/**
 * @Roles() derived from the 0003 matrix for (module, action), plus the tenant's role restrictions.
 * Whether the caller sees all rows or only their own is the service's job (permissionScope).
 */
export const Permission = (module: Module, action: Action, ...also: RequiredPermission[]) => {
  const required = [{ module, action }, ...also];
  return applyDecorators(
    Roles(...ALL_ROLES.filter((role) => required.every((p) => permissionScope(role, p.module, p.action)))),
    SetMetadata(PERMISSION, required),
  );
};

/** Reachable while the user still has to change their password (0005 first login). */
export const AllowPasswordChangePending = () => SetMetadata(ALLOW_PASSWORD_CHANGE_PENDING, true);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);
