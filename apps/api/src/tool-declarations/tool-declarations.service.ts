/// <reference types="multer" />
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { permissionScope } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { tenantWhere } from '../common/tenant-scope.js';
import { FilesService } from '../files/files.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { businessDay } from '../job-orders/numbers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateDeclarationDto, ListDeclarationsQuery, TechniciansQuery } from './tool-declarations.dto.js';

const INCLUDE = {
  technician: { select: { id: true, firstName: true, lastName: true } },
  items: { include: { tool: { select: { id: true, name: true } } } },
} as const;

/** Technician tool declarations (Inventory W11, I-F15): a technician declares the tools they hold, with evidence. */
@Injectable()
export class ToolDeclarationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  async create(user: AuthUser, dto: CreateDeclarationDto, uploads: Express.Multer.File[] = []) {
    if (user.role !== 'TECHNICIAN') throw new ForbiddenException('Only technicians declare their own tools');
    const tenantId = user.tenantId!;
    if (!uploads.length) throw new BadRequestException('At least one attachment is required');
    uploads.forEach((u) => this.files.check(u));
    const toolIds = dto.items.map((i) => i.toolId);
    if (new Set(toolIds).size !== toolIds.length) throw new BadRequestException('Each tool can be declared once');
    if ((await this.prisma.tool.count({ where: { id: { in: toolIds }, tenantId, isActive: true } })) !== toolIds.length) {
      throw new BadRequestException('Unknown or inactive tool');
    }

    const declaration = await this.prisma.toolDeclaration.create({
      data: {
        tenantId,
        technicianId: user.id,
        category: dto.category,
        remarks: dto.remarks,
        issueDate: dto.issueDate ? new Date(dto.issueDate) : undefined,
        createdById: user.id,
        updatedById: user.id,
        items: { create: dto.items },
      },
    });
    // shortcut: files are stored after the row commits; an object-store outage leaves a declaration with fewer files.
    // Move to a two-step draft/submit if that is ever seen.
    for (const upload of uploads) {
      await this.files.store(user, { type: 'TOOL_DECLARATION', id: declaration.id, tenantId }, 'DECLARATION_EVIDENCE', upload);
    }
    return this.get(user, declaration.id);
  }

  list(user: AuthUser, q: ListDeclarationsQuery) {
    return this.prisma.toolDeclaration.findMany({
      where: { AND: [this.scope(user), this.pickedTenant(user, q.tenantId), q.after ? { id: { lt: q.after } } : {}], technicianId: q.technicianId, deletedAt: null },
      include: INCLUDE,
      orderBy: { id: 'desc' },
      take: Math.min(q.limit ?? 50, 200),
    });
  }

  /** Active technicians the caller may filter by: the tenant's for staff, only themselves for a technician (own scope). */
  technicians(user: AuthUser, q: TechniciansQuery) {
    const own = permissionScope(user.role, 'TECHNICIAN_PORTAL', 'R') === 'own';
    return this.prisma.user.findMany({
      where: {
        AND: [tenantWhere(user), this.pickedTenant(user, q.tenantId), own ? { id: user.id } : {}],
        role: 'TECHNICIAN',
        isActive: true,
        deletedAt: null,
        isSystem: false,
      },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
  }

  async get(user: AuthUser, id: string) {
    const declaration = await this.prisma.toolDeclaration.findFirst({ where: { AND: [{ id }, this.scope(user)], deletedAt: null }, include: INCLUDE });
    if (!declaration) throw new NotFoundException();
    return { ...declaration, files: await this.files.list('TOOL_DECLARATION', id) };
  }

  async file(user: AuthUser, id: string, fileId: string) {
    await this.get(user, id);
    return this.files.download('TOOL_DECLARATION', id, fileId);
  }

  /** A technician withdraws their own declaration, in the month it was made (legacy UI rule, now on the server). */
  async remove(user: AuthUser, id: string) {
    const declaration = await this.get(user, id);
    if (declaration.technicianId !== user.id) throw new ForbiddenException();
    const { timezone } = await this.prisma.tenant.findUniqueOrThrow({ where: { id: declaration.tenantId } });
    if (businessDay(declaration.createdAt, timezone).slice(0, 7) !== businessDay(new Date(), timezone).slice(0, 7)) {
      throw new ConflictException('Only declarations of the current month can be withdrawn');
    }
    await this.prisma.toolDeclaration.update({ where: { id }, data: { deletedAt: new Date(), updatedById: user.id } });
  }

  /** The tenant a SUPER_ADMIN picked in the sidebar; everyone else is already held to their own by `tenantWhere`. */
  private pickedTenant(user: AuthUser, tenantId?: string): Prisma.ToolDeclarationWhereInput & Prisma.UserWhereInput {
    return user.role === 'SUPER_ADMIN' && tenantId ? { tenantId } : {};
  }

  /** TECHNICIAN_PORTAL read scope (0003): technicians see their own declarations. */
  private scope(user: AuthUser): Prisma.ToolDeclarationWhereInput {
    const own = permissionScope(user.role, 'TECHNICIAN_PORTAL', 'R') === 'own';
    return own ? { AND: [tenantWhere(user), { technicianId: user.id }] } : tenantWhere(user);
  }
}
