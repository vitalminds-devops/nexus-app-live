import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client.js';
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

    const usable = user && canLogIn(user);
    const ok = await bcrypt.compare(password, usable ? user.passwordHash : DUMMY_HASH);
    if (!usable || !ok) {
      if (usable) await this.recordFailure(user.id);
      throw new UnauthorizedException('Invalid login or password');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.lockSessions(tx, user.id);
      const current = await tx.user.findUniqueOrThrow({
        where: { id: user.id },
        include: { tenant: { select: { isActive: true } } },
      });
      if (current.tokenVersion !== user.tokenVersion || !canLogIn(current)) {
        throw new UnauthorizedException('Invalid login or password');
      }
      await tx.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
      });
      return this.issue(tx, current.id, current.tokenVersion, current.mustChangePassword, randomUUID(), client);
    }, { isolationLevel: 'ReadCommitted' });
  }

  async refresh(token: string | undefined, client: ClientInfo): Promise<IssuedTokens> {
    if (!token) throw new UnauthorizedException();
    const identity = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(token) },
      select: { id: true, userId: true },
    });
    if (!identity) throw new UnauthorizedException();

    const tokens = await this.prisma.$transaction(async (tx) => {
      await this.lockSessions(tx, identity.userId);
      const row = await tx.refreshToken.findUnique({
        where: { id: identity.id },
        include: { user: { include: { tenant: { select: { isActive: true } } } } },
      });
      if (!row) return null;
      if (row.revokedAt) {
        // A revoked token came back. Commit family revocation before rejecting the request.
        await this.revokeFamily(tx, row.familyId);
        return null;
      }
      const u = row.user;
      const now = new Date();
      if (row.expiresAt <= now || !u.isActive || u.deletedAt || u.isSystem || u.tenant?.isActive === false) {
        return null;
      }
      await tx.refreshToken.update({ where: { id: row.id }, data: { revokedAt: now } });
      return this.issue(tx, u.id, u.tokenVersion, u.mustChangePassword, row.familyId, client, row.id);
    }, { isolationLevel: 'ReadCommitted' });
    if (!tokens) throw new UnauthorizedException();
    return tokens;
  }

  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(token) },
      select: { userId: true, familyId: true },
    });
    if (!row) return;
    await this.prisma.$transaction(async (tx) => {
      await this.lockSessions(tx, row.userId);
      await this.revokeFamily(tx, row.familyId);
    }, { isolationLevel: 'ReadCommitted' });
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

    const passwordHash = await bcrypt.hash(next, BCRYPT_COST);
    return this.prisma.$transaction(async (tx) => {
      await this.lockSessions(tx, userId);
      // The password check above must still describe the account we are updating.
      const current = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        include: { tenant: { select: { isActive: true } } },
      });
      if (current.tokenVersion !== user.tokenVersion || !current.isActive || current.deletedAt || current.tenant?.isActive === false) {
        throw new UnauthorizedException();
      }
      const updated = await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          mustChangePassword: false,
          tokenVersion: { increment: 1 },
          updatedById: userId,
        },
      });
      await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      return this.issue(tx, updated.id, updated.tokenVersion, false, randomUUID(), client);
    }, { isolationLevel: 'ReadCommitted' });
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

  // Account lifecycle operations already update the user before ending sessions.
  // Take the same lock before touching token state, including across API instances.
  private async lockSessions(tx: Prisma.TransactionClient, userId: string) {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR NO KEY UPDATE`;
  }

  private async revokeFamily(tx: Prisma.TransactionClient, familyId: string) {
    await tx.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private async issue(
    tx: Prisma.TransactionClient,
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
    const created = await tx.refreshToken.create({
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
      await tx.refreshToken.update({ where: { id: replacesId }, data: { replacedById: created.id } });
    }
    return { accessToken, expiresIn: ACCESS_TOKEN_TTL_SECONDS, refreshToken, mustChangePassword };
  }
}

function canLogIn(user: {
  isActive: boolean;
  deletedAt: Date | null;
  isSystem: boolean;
  lockedUntil: Date | null;
  tenant: { isActive: boolean } | null;
}) {
  return user.isActive && !user.deletedAt && !user.isSystem && (!user.lockedUntil || user.lockedUntil <= new Date()) && user.tenant?.isActive !== false;
}
