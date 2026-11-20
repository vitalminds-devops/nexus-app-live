import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { passwordPolicyError } from './password-policy.js';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_TTL_SECONDS,
  hashRefreshToken,
  newRefreshToken,
  REFRESH_TOKEN_TTL_MS,
  type AccessTokenClaims,
} from './tokens.js';

export const BCRYPT_COST = 12;
export const MAX_FAILED_LOGINS = 10;
export const LOCK_MS = 15 * 60 * 1000;

export interface ClientInfo {
  ip?: string;
  userAgent?: string;
}

export interface IssuedTokens {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  mustChangePassword: boolean;
}

// Unknown users are compared against this, so response time doesn't reveal which accounts exist.
const DUMMY_HASH = bcrypt.hashSync('nexus-dummy-password', BCRYPT_COST);

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(login: string, password: string, client: ClientInfo): Promise<IssuedTokens> {
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ email: login }, { username: login }], deletedAt: null, isSystem: false },
      include: { tenant: { select: { isActive: true } } },
    });

    const now = new Date();
    const usable = user && user.isActive && !(user.lockedUntil && user.lockedUntil > now) && (!user.tenant || user.tenant.isActive);
    const ok = await bcrypt.compare(password, usable ? user.passwordHash : DUMMY_HASH);
    if (!usable || !ok) {
      if (usable) await this.recordFailure(user.id);
      throw new UnauthorizedException('Invalid login or password');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now },
    });
    return this.issue(user.id, user.tokenVersion, user.mustChangePassword, randomUUID(), client);
  }

  async refresh(token: string | undefined, client: ClientInfo): Promise<IssuedTokens> {
    if (!token) throw new UnauthorizedException();
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(token) },
      include: { user: { include: { tenant: { select: { isActive: true } } } } },
    });
    if (!row) throw new UnauthorizedException();

    if (row.revokedAt) {
      // A revoked token came back: it was stolen or replayed. Kill the whole login.
      await this.revokeFamily(row.familyId);
      throw new UnauthorizedException();
    }
    const u = row.user;
    if (row.expiresAt <= new Date() || !u.isActive || u.deletedAt || u.isSystem || (u.tenant && !u.tenant.isActive)) {
      throw new UnauthorizedException();
    }

    // Conditional revoke: if a concurrent refresh already used this token, treat it as reuse.
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: row.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) {
      await this.revokeFamily(row.familyId);
      throw new UnauthorizedException();
    }
    return this.issue(u.id, u.tokenVersion, u.mustChangePassword, row.familyId, client, row.id);
  }

  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashRefreshToken(token) } });
    if (row) await this.revokeFamily(row.familyId);
  }

  async changePassword(userId: string, current: string, next: string, client: ClientInfo): Promise<IssuedTokens> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await bcrypt.compare(current, user.passwordHash))) {
      throw new BadRequestException('Current password is incorrect');
    }
    const policyError = passwordPolicyError(next, user);
    if (policyError) throw new BadRequestException(policyError);
    if (await bcrypt.compare(next, user.passwordHash)) {
      throw new BadRequestException('New password must differ from the current one');
    }

    // New password ends every other session: bump token_version and revoke all refresh tokens.
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      return tx.user.update({
        where: { id: userId },
        data: {
          passwordHash: await bcrypt.hash(next, BCRYPT_COST),
          mustChangePassword: false,
          tokenVersion: { increment: 1 },
          updatedById: userId,
        },
      });
    });
    return this.issue(updated.id, updated.tokenVersion, false, randomUUID(), client);
  }

  private async recordFailure(userId: string) {
    const { failedLoginCount } = await this.prisma.user.update({
      where: { id: userId },
      data: { failedLoginCount: { increment: 1 } },
    });
    if (failedLoginCount >= MAX_FAILED_LOGINS) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCK_MS) },
      });
    }
  }

  private async revokeFamily(familyId: string) {
    await this.prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private async issue(
    userId: string,
    tokenVersion: number,
    mustChangePassword: boolean,
    familyId: string,
    client: ClientInfo,
    replacesId?: string,
  ): Promise<IssuedTokens> {
    const claims: AccessTokenClaims = { sub: userId, tv: tokenVersion };
    const accessToken = await this.jwt.signAsync(claims, {
      algorithm: 'HS256',
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
    });

    const refreshToken = newRefreshToken();
    const created = await this.prisma.refreshToken.create({
      data: {
        userId,
        familyId,
        tokenHash: hashRefreshToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
        ip: client.ip,
        userAgent: client.userAgent,
      },
    });
    if (replacesId) {
      await this.prisma.refreshToken.update({ where: { id: replacesId }, data: { replacedById: created.id } });
    }
    return { accessToken, expiresIn: ACCESS_TOKEN_TTL_SECONDS, refreshToken, mustChangePassword };
  }
}
