import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '@nexus/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from './auth-user.js';
import { ALLOW_PASSWORD_CHANGE_PENDING, IS_PUBLIC, PERMISSION, ROLES, type RequiredPermission } from './decorators.js';
import { ACCESS_TOKEN_AUDIENCE, ACCESS_TOKEN_ISSUER, type AccessTokenClaims } from './tokens.js';

/** Global guard: verifies the access token, reloads the user, then checks @Roles(). Fails closed. */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const user = await this.authenticate(req.headers.authorization);

    if (user.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE_PENDING, targets)) {
      throw new ForbiddenException({ code: 'PASSWORD_CHANGE_REQUIRED', message: 'Password change required' });
    }

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, targets);
    if (!roles) {
      this.logger.error(`No @Roles() or @Public() on ${ctx.getClass().name}.${ctx.getHandler().name}`);
      throw new ForbiddenException();
    }
    if (!roles.includes(user.role)) throw new ForbiddenException();

    const permission = this.reflector.getAllAndOverride<RequiredPermission | undefined>(PERMISSION, targets);
    if (permission && user.tenantId) {
      const restricted = await this.prisma.roleModuleRestriction.findUnique({
        where: { tenantId_role_module: { tenantId: user.tenantId, role: user.role, module: permission.module } },
        select: { id: true },
      });
      if (restricted) throw new ForbiddenException();
    }

    req.user = user;
    return true;
  }

  private async authenticate(header: string | undefined): Promise<AuthUser> {
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException();

    let claims: AccessTokenClaims;
    try {
      claims = await this.jwt.verifyAsync<AccessTokenClaims>(token, {
        algorithms: ['HS256'],
        issuer: ACCESS_TOKEN_ISSUER,
        audience: ACCESS_TOKEN_AUDIENCE,
      });
    } catch {
      throw new UnauthorizedException();
    }

    const user = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      select: {
        id: true,
        tenantId: true,
        role: true,
        mustChangePassword: true,
        isActive: true,
        isSystem: true,
        deletedAt: true,
        tokenVersion: true,
        tenant: { select: { isActive: true } },
      },
    });
    if (
      !user ||
      !user.isActive ||
      user.isSystem ||
      user.deletedAt ||
      user.tokenVersion !== claims.tv ||
      (user.tenant && !user.tenant.isActive)
    ) {
      throw new UnauthorizedException();
    }
    return { id: user.id, tenantId: user.tenantId, role: user.role, mustChangePassword: user.mustChangePassword };
  }
}
