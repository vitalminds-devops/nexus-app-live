import { BadRequestException, Body, Controller, Get, Injectable, Put, Query } from '@nestjs/common';
import { MODULES, ROLES, UNRESTRICTABLE_ROLES, type Module, type Role } from '@nexus/shared';
import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import { audit } from '../common/audit.js';
import { tenantForCreate } from '../common/tenant-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';

class TenantQuery {
  // SUPER_ADMIN only; ignored for ADMIN, who always acts on their own tenant.
  @IsOptional() @IsUUID() tenantId?: string;
}

class SetRestrictionDto extends TenantQuery {
  @IsIn(ROLES) role!: Role;
  @IsIn(MODULES) module!: Module;
  @IsBoolean() restricted!: boolean;
}

@Injectable()
export class RoleRestrictionsService {
  constructor(private readonly prisma: PrismaService) {}

  list(user: AuthUser, tenantId?: string) {
    return this.prisma.roleModuleRestriction.findMany({
      where: { tenantId: tenantForCreate(user, tenantId) },
      select: { role: true, module: true, createdAt: true, createdById: true },
      orderBy: [{ role: 'asc' }, { module: 'asc' }],
    });
  }

  /** 0003: narrow-only. Idempotent: setting the current state again changes nothing and logs nothing. */
  async set(user: AuthUser, dto: SetRestrictionDto) {
    if (UNRESTRICTABLE_ROLES.includes(dto.role)) throw new BadRequestException(`${dto.role} cannot be restricted`);
    const tenantId = tenantForCreate(user, dto.tenantId);
    const key = { tenantId_role_module: { tenantId, role: dto.role, module: dto.module } };

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.roleModuleRestriction.findUnique({ where: key });
      if (dto.restricted === !!existing) return;
      const row = dto.restricted
        ? await tx.roleModuleRestriction.create({ data: { tenantId, role: dto.role, module: dto.module, createdById: user.id } })
        : await tx.roleModuleRestriction.delete({ where: key });
      await audit(tx, {
        tenantId,
        action: dto.restricted ? 'restriction.add' : 'restriction.remove',
        entity: 'role_module_restrictions',
        entityId: row.id,
        data: { role: dto.role, module: dto.module },
        actorId: user.id,
      });
    });
    return { role: dto.role, module: dto.module, restricted: dto.restricted };
  }
}

// Managing access is tenant administration, so ADMIN and SUPER_ADMIN only (not every role with SETTINGS).
@Controller('role-restrictions')
export class RoleRestrictionsController {
  constructor(private readonly service: RoleRestrictionsService) {}

  @Roles('SUPER_ADMIN', 'ADMIN')
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.service.list(user, q.tenantId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN')
  @Put()
  set(@CurrentUser() user: AuthUser, @Body() dto: SetRestrictionDto) {
    return this.service.set(user, dto);
  }
}
