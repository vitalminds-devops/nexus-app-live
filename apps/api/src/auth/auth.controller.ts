import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ROLES } from '@nexus/shared';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from './auth-user.js';
import { AuthService, type ClientInfo, type IssuedTokens } from './auth.service.js';
import { AllowPasswordChangePending, CurrentUser, Public, Roles } from './decorators.js';
import { authLimit } from './rate-limit.js';
import { REFRESH_COOKIE, REFRESH_TOKEN_TTL_MS } from './tokens.js';

class LoginDto {
  @IsString() @MinLength(1) @MaxLength(254) login!: string;
  @IsString() @MinLength(1) @MaxLength(200) password!: string;
}

class ChangePasswordDto {
  @IsString() @MinLength(1) @MaxLength(200) currentPassword!: string;
  @IsString() @MinLength(1) @MaxLength(200) newPassword!: string;
}

const MINUTE = 60_000;

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @Throttle({ default: { limit: authLimit(5), ttl: MINUTE } })
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.auth.login(dto.login.trim(), dto.password, client(req)));
  }

  @Public()
  @Throttle({ default: { limit: authLimit(30), ttl: MINUTE } })
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      return this.respond(res, await this.auth.refresh(req.cookies?.[REFRESH_COOKIE], client(req)));
    } catch (e) {
      this.clearCookie(res);
      throw e;
    }
  }

  // Public so an expired access token can still end the session; it only acts on the caller's own cookie.
  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.cookies?.[REFRESH_COOKIE]);
    this.clearCookie(res);
  }

  @Roles(...ROLES)
  @AllowPasswordChangePending()
  @Throttle({ default: { limit: authLimit(5), ttl: 60 * MINUTE } })
  @Post('change-password')
  @HttpCode(200)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.auth.changePassword(user.id, dto.currentPassword, dto.newPassword, client(req)));
  }

  @Roles(...ROLES)
  @AllowPasswordChangePending()
  @Get('me')
  /** Everything the web shell needs: who, which tenant (branding, timezone), and the modules the tenant switched off for this role (0003). */
  async me(@CurrentUser() user: AuthUser) {
    const me = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        id: true,
        tenantId: true,
        role: true,
        email: true,
        username: true,
        firstName: true,
        lastName: true,
        mustChangePassword: true,
        tenant: { select: { id: true, name: true, primaryColor: true, logoFileId: true, timezone: true } },
      },
    });
    const restrictedModules = me.tenantId
      ? (await this.prisma.roleModuleRestriction.findMany({ where: { tenantId: me.tenantId, role: me.role }, select: { module: true } })).map((r) => r.module)
      : [];
    return { ...me, restrictedModules };
  }

  private respond(res: Response, tokens: IssuedTokens) {
    res.cookie(REFRESH_COOKIE, tokens.refreshToken, { ...this.cookieOptions(), maxAge: REFRESH_TOKEN_TTL_MS });
    return { accessToken: tokens.accessToken, expiresIn: tokens.expiresIn, mustChangePassword: tokens.mustChangePassword };
  }

  private clearCookie(res: Response) {
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
  }

  private cookieOptions() {
    return {
      httpOnly: true,
      secure: true,
      sameSite: 'strict' as const,
      path: '/auth',
      // Browsers reject Domain=localhost; host-only is equivalent there.
      domain: this.env.cookieDomain === 'localhost' ? undefined : this.env.cookieDomain,
    };
  }
}

function client(req: Request): ClientInfo {
  return { ip: req.ip, userAgent: req.get('user-agent')?.slice(0, 500) };
}
