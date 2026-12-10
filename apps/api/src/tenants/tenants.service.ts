/// <reference types="multer" />
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { FilesService } from '../files/files.service.js';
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
    private readonly files: FilesService,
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

  /** Replaces the logo (0006: a private file, owner TENANT). The old file is soft deleted, like every file. */
  async setLogo(user: AuthUser, id: string, upload: Express.Multer.File | undefined) {
    await this.get(user, id);
    const file = await this.files.store(user, { type: 'TENANT', id, tenantId: id }, 'TENANT_LOGO', upload);
    await this.swapLogo(user, id, file.id);
    return this.get(user, id);
  }

  async removeLogo(user: AuthUser, id: string) {
    await this.get(user, id);
    await this.swapLogo(user, id, null);
  }

  /**
   * The logo for the shell: every signed-in user of the tenant may see it (the sidebar shows it to all roles), which
   * is wider than TENANTS read. SUPER_ADMIN sees any tenant's.
   */
  async logo(user: AuthUser, id: string) {
    if (user.role !== 'SUPER_ADMIN' && user.tenantId !== id) throw new NotFoundException();
    const tenant = await this.prisma.tenant.findUnique({ where: { id }, select: { logoFileId: true } });
    if (!tenant?.logoFileId) throw new NotFoundException();
    return this.files.download('TENANT', id, tenant.logoFileId);
  }

  private async swapLogo(user: AuthUser, id: string, logoFileId: string | null) {
    await this.prisma.$transaction(async (tx) => {
      const { logoFileId: previous } = await tx.tenant.findUniqueOrThrow({ where: { id }, select: { logoFileId: true } });
      await tx.tenant.update({ where: { id }, data: { logoFileId, updatedById: user.id } });
      if (previous) await tx.file.update({ where: { id: previous }, data: { deletedAt: new Date(), updatedById: user.id } });
    });
  }

  // The tenants table is the tenant itself, so "own tenant" is id = caller's tenant.
  private scope(user: AuthUser) {
    return user.role === 'SUPER_ADMIN' ? {} : { id: user.tenantId! };
  }
}
