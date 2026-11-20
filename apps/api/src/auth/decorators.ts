import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '@nexus/shared';
import type { AuthUser } from './auth-user.js';

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';
export const ALLOW_PASSWORD_CHANGE_PENDING = 'allowPasswordChangePending';

/** Skips authentication. Every public endpoint must say so explicitly. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Roles allowed to call the handler. A handler with neither @Roles() nor @Public() is denied. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

/** Reachable while the user still has to change their password (0005 first login). */
export const AllowPasswordChangePending = () => SetMetadata(ALLOW_PASSWORD_CHANGE_PENDING, true);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);
