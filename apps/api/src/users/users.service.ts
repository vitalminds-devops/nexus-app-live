import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { permissionScope } from '@nexus/shared';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import type { AuthUser } from '../auth/auth-user.js';
import { BCRYPT_COST } from '../auth/auth.service.js';
import { audit } from '../common/audit.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { tenantForCreate, tenantWhere } from '../common/tenant-scope.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReferenceDataService } from '../reference-data/reference-data.service.js';
import type { CreateUserDto, ListUsersQuery, UpdateUserDto } from './users.dto.js';

// Never select password_hash or lockout internals.
const PUBLIC_FIELDS = {
  id: true,
  tenantId: true,
  role: true,
  email: true,
  username: true,
  firstName: true,
  lastName: true,
  position: true,
  department: true,
  mobileNumber: true,
  salesTeamId: true,
  salesStep: true,
  employmentType: true,
  office: true,
  isActive: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

/** 0005: random, shown once to the admin, never derived from the name. */
const temporaryPassword = () => randomBytes(12).toString('base64url');

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly referenceData: ReferenceDataService,
  ) {}

  list(user: AuthUser, query: ListUsersQuery) {
    return this.prisma.user.findMany({
      where: {
        AND: [this.readScope(user), user.role === 'SUPER_ADMIN' && query.tenantId ? { tenantId: query.tenantId } : {}],
        role: query.role,
        deletedAt: null,
        isSystem: false,
      },
      select: PUBLIC_FIELDS,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
  }

  /** id, name and role only: no contact details or login names leave through the picker. */
  lookup(user: AuthUser, query: ListUsersQuery) {
    return this.prisma.user.findMany({
      where: {
        AND: [user.role === 'SUPER_ADMIN' && query.tenantId ? { tenantId: query.tenantId } : tenantWhere(user)],
        tenantId: { not: null },
        role: query.role,
        isActive: true,
        deletedAt: null,
        isSystem: false,
      },
      select: { id: true, firstName: true, lastName: true, role: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
  }

  async get(user: AuthUser, id: string) {
    const found = await this.prisma.user.findFirst({
      // AND, not spread: readScope() may key on `id` and would overwrite the requested one.
      where: { AND: [{ id }, this.readScope(user)], deletedAt: null, isSystem: false },
      select: PUBLIC_FIELDS,
    });
    if (!found) throw new NotFoundException();
    return found;
  }

  async create(actor: AuthUser, dto: CreateUserDto) {
    if (!dto.email && !dto.username) throw new BadRequestException('email or username is required');
    const { tenantId: requestedTenant, ...fields } = dto;
    let tenantId: string | null = null;
    if (dto.role === 'SUPER_ADMIN') {
      if (actor.role !== 'SUPER_ADMIN') throw new ForbiddenException();
    } else {
      tenantId = tenantForCreate(actor, requestedTenant);
      await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } }).catch(() => {
        throw new BadRequestException('Unknown tenant');
      });
    }
    if (dto.salesTeamId && !tenantId) throw new BadRequestException('Platform users have no sales team');
    if (tenantId) await this.referenceData.checkRef(tenantId, 'salesTeam', dto.salesTeamId);

    const password = temporaryPassword();
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: { ...fields, tenantId, passwordHash, mustChangePassword: true, createdById: actor.id, updatedById: actor.id },
          select: PUBLIC_FIELDS,
        });
        await audit(tx, { tenantId, action: 'user.create', entity: 'users', entityId: u.id, data: { role: u.role }, actorId: actor.id });
        return u;
      });
      return { user: created, temporaryPassword: password };
    } catch (e) {
      rethrowUniqueViolation(e, 'Email or username already in use');
    }
  }

  async update(actor: AuthUser, id: string, dto: UpdateUserDto) {
    if (id.toLowerCase() === actor.id && (dto.role !== undefined || dto.isActive === false)) {
      throw new BadRequestException('You cannot change your own role or deactivate yourself');
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const target = await this.lockWritable(tx, actor, id);
        // Tenant users and platform users can't be converted into each other.
        if (dto.role !== undefined && (dto.role === 'SUPER_ADMIN') !== (target.role === 'SUPER_ADMIN')) {
          throw new BadRequestException('Cannot move a user between tenant and platform roles');
        }
        const email = dto.email === undefined ? target.email : dto.email;
        const username = dto.username === undefined ? target.username : dto.username;
        if (!email && !username) throw new BadRequestException('email or username is required');
        if (target.tenantId) await this.referenceData.checkRef(target.tenantId, 'salesTeam', dto.salesTeamId, tx);
        else if (dto.salesTeamId) throw new BadRequestException('Platform users have no sales team');

        const roleChanged = dto.role !== undefined && dto.role !== target.role;
        const deactivated = dto.isActive === false && target.isActive;
        const u = await tx.user.update({
          where: { id },
          data: { ...dto, updatedById: actor.id, ...(roleChanged || deactivated ? { tokenVersion: { increment: 1 } } : {}) },
          select: PUBLIC_FIELDS,
        });
        if (roleChanged || deactivated) await this.endSessions(tx, id);
        if (roleChanged) {
          await audit(tx, { tenantId: target.tenantId, action: 'user.role', entity: 'users', entityId: id, data: { from: target.role, to: u.role }, actorId: actor.id });
        }
        if (dto.isActive !== undefined && dto.isActive !== target.isActive) {
          await audit(tx, { tenantId: target.tenantId, action: dto.isActive ? 'user.activate' : 'user.deactivate', entity: 'users', entityId: id, actorId: actor.id });
        }
        return u;
      }, { isolationLevel: 'ReadCommitted' });
    } catch (e) {
      rethrowUniqueViolation(e, 'Email or username already in use');
    }
  }

  async resetPassword(actor: AuthUser, id: string) {
    const password = temporaryPassword();
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    await this.prisma.$transaction(async (tx) => {
      const target = await this.lockWritable(tx, actor, id);
      await tx.user.update({
        where: { id },
        data: { passwordHash, mustChangePassword: true, failedLoginCount: 0, lockedUntil: null, tokenVersion: { increment: 1 }, updatedById: actor.id },
      });
      await this.endSessions(tx, id);
      await audit(tx, { tenantId: target.tenantId, action: 'user.reset_password', entity: 'users', entityId: id, actorId: actor.id });
    }, { isolationLevel: 'ReadCommitted' });
    return { temporaryPassword: password };
  }

  /** Soft delete (CLAUDE.md: no hard deletes of users). */
  async remove(actor: AuthUser, id: string) {
    if (id.toLowerCase() === actor.id) throw new BadRequestException('You cannot delete yourself');
    await this.prisma.$transaction(async (tx) => {
      const target = await this.lockWritable(tx, actor, id);
      await tx.user.update({
        where: { id },
        data: { deletedAt: new Date(), isActive: false, tokenVersion: { increment: 1 }, updatedById: actor.id },
      });
      await this.endSessions(tx, id);
      await audit(tx, { tenantId: target.tenantId, action: 'user.delete', entity: 'users', entityId: id, actorId: actor.id });
    }, { isolationLevel: 'ReadCommitted' });
  }

  /** USERS read scope: `own` roles see only themselves. */
  private readScope(user: AuthUser) {
    return permissionScope(user.role, 'USERS', 'R') === 'own' ? { id: user.id } : tenantWhere(user);
  }

  private async lockWritable(tx: Prisma.TransactionClient, actor: AuthUser, id: string) {
    const scope = tenantWhere(actor);
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM users WHERE id = ${id}::uuid
        AND (${actor.role === 'SUPER_ADMIN'} OR tenant_id = ${scope.tenantId ?? null}::uuid)
        AND deleted_at IS NULL AND NOT is_system
      FOR NO KEY UPDATE`;
    if (!rows.length) throw new NotFoundException();
    const target = await tx.user.findFirst({
      where: { AND: [{ id }, tenantWhere(actor)], deletedAt: null, isSystem: false },
    });
    if (!target) throw new NotFoundException();
    return target;
  }

  private endSessions(tx: Prisma.TransactionClient, userId: string) {
    return tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }
}
