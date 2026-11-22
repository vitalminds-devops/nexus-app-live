import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { LocationsService } from '../locations/locations.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateTenantDto, UpdateTenantDto } from './tenants.dto.js';

/** "HH:MM" → a Date on 1970-01-01 UTC, which Prisma stores in a `time` column. */
const toTime = (v: string | null | undefined) => (v == null ? v : new Date(`1970-01-01T${v}:00Z`));

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: LocationsService,
  ) {}

  async create(user: AuthUser, dto: CreateTenantDto) {
    await this.locations.checkServiceArea(dto.serviceArea);
    try {
      return await this.prisma.tenant.create({
        data: {
          ...dto,
          leadWindowStart: toTime(dto.leadWindowStart),
          leadWindowEnd: toTime(dto.leadWindowEnd),
          createdById: user.id,
          updatedById: user.id,
        },
      });
    } catch (e) {
      rethrowUniqueViolation(e, 'Slug already in use');
    }
  }

  list(user: AuthUser) {
    return this.prisma.tenant.findMany({ where: this.scope(user), orderBy: { name: 'asc' } });
  }

  async get(user: AuthUser, id: string) {
    // AND, not spread: scope() also keys on `id` and would overwrite the requested one.
    const tenant = await this.prisma.tenant.findFirst({ where: { AND: [{ id }, this.scope(user)] } });
    if (!tenant) throw new NotFoundException();
    return tenant;
  }

  async update(user: AuthUser, id: string, dto: UpdateTenantDto) {
    await this.get(user, id);
    if (dto.isActive !== undefined && user.role !== 'SUPER_ADMIN') throw new ForbiddenException();
    await this.locations.checkServiceArea(dto.serviceArea);
    return this.prisma.tenant.update({
      where: { id },
      data: {
        ...dto,
        leadWindowStart: toTime(dto.leadWindowStart),
        leadWindowEnd: toTime(dto.leadWindowEnd),
        updatedById: user.id,
      },
    });
  }

  // The tenants table is the tenant itself, so "own tenant" is id = caller's tenant.
  private scope(user: AuthUser) {
    return user.role === 'SUPER_ADMIN' ? {} : { id: user.tenantId! };
  }
}
