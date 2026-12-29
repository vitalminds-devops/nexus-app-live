/// <reference types="multer" />
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { permissionScope, type ToolDeclarationsSummary } from '@nexus/shared';
import { randomUUIDv7 } from 'node:crypto';
import type { AuthUser } from '../auth/auth-user.js';
import { monthBounds } from '../common/period.js';
import type { TenantQuery } from '../common/tenant-query.js';
import { tenantList, tenantWhere } from '../common/tenant-scope.js';
import { FilesService } from '../files/files.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { businessDay } from '../job-orders/numbers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateDeclarationDto, ListDeclarationsQuery, TechniciansQuery } from './tool-declarations.dto.js';

const INCLUDE = {
  technician: { select: { id: true, firstName: true, lastName: true } },
  items: { include: { tool: { select: { id: true, name: true } } } },
} as const;
const UPLOAD_TIMEOUT_MS = 15_000;

/** Technician tool declarations (Inventory W11, I-F15): a technician declares the tools they hold, with evidence. */
@Injectable()
export class ToolDeclarationsService {
  private readonly logger = new Logger(ToolDeclarationsService.name);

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

    const declarationId = randomUUIDv7();
    const owner = { type: 'TOOL_DECLARATION', id: declarationId, tenantId } as const;
    const attemptedIds: string[] = [];
    let pendingFile: ReturnType<FilesService['storeBytes']> | undefined;
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockPublication(tx, declarationId);
        const declaration = await tx.toolDeclaration.create({
          data: {
            id: declarationId,
            tenantId,
            technicianId: user.id,
            category: dto.category,
            remarks: dto.remarks,
            issueDate: dto.issueDate ? new Date(dto.issueDate) : undefined,
            createdById: user.id,
            updatedById: user.id,
            items: { create: dto.items },
          },
          include: INCLUDE,
        });
        const files = [];
        for (const upload of uploads) {
          const id = randomUUIDv7();
          attemptedIds.push(id);
          pendingFile = this.files.storeBytes(
            tx, user, owner, 'DECLARATION_EVIDENCE', id, upload.originalname, upload.buffer, AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
          );
          files.push(await pendingFile);
        }
        return { ...declaration, files };
      }, { timeout: uploads.length * UPLOAD_TIMEOUT_MS + 10_000 });
    } catch (error) {
      if (pendingFile) {
        await Promise.allSettled([pendingFile]);
        try {
          // The publisher may still be committing after a lost acknowledgement.
          await this.lockPublication(this.prisma, declarationId);
          await this.files.discardUnpublished(tenantId, attemptedIds, AbortSignal.timeout(5_000));
        } catch {
          this.logger.warn(`Unable to discard unpublished declaration evidence for ${tenantId}/${declarationId}`);
        }
      }
      throw error;
    }
  }

  private async lockPublication(db: Pick<Prisma.TransactionClient, '$queryRaw'>, declarationId: string) {
    await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`tool-declaration:${declarationId}`}, 0))`;
  }

  list(user: AuthUser, q: ListDeclarationsQuery) {
    return this.prisma.toolDeclaration.findMany({
      where: { AND: [this.scope(user), this.pickedTenant(user, q.tenantId), q.after ? { id: { lt: q.after } } : {}], technicianId: q.technicianId, deletedAt: null },
      include: INCLUDE,
      orderBy: { id: 'desc' },
      take: Math.min(q.limit ?? 50, 200),
    });
  }

  /** The strip: this month's declarations in the caller's read scope; a declaration "with files" has a live evidence file. */
  async summary(user: AuthUser, q: TenantQuery): Promise<ToolDeclarationsSummary> {
    const { start, end } = await monthBounds(this.prisma, user.tenantId ?? q.tenantId);
    const tenantId = tenantList(user, q.tenantId).tenantId ?? null;
    const own = permissionScope(user.role, 'TECHNICIAN_PORTAL', 'R') === 'own' ? user.id : null;
    const [r] = await this.prisma.$queryRaw<{ total: number; technicians: number; withFiles: number }[]>(Prisma.sql`
      SELECT count(*)::int AS total, count(DISTINCT d.technician_id)::int AS technicians,
             (count(*) FILTER (WHERE EXISTS (
                SELECT 1 FROM files f WHERE f.owner_type = 'TOOL_DECLARATION' AND f.owner_id = d.id AND f.deleted_at IS NULL)))::int AS "withFiles"
      FROM tool_declarations d
      WHERE d.deleted_at IS NULL AND d.created_at >= ${start} AND d.created_at < ${end}
        AND (${tenantId}::uuid IS NULL OR d.tenant_id = ${tenantId}::uuid)
        AND (${own}::uuid IS NULL OR d.technician_id = ${own}::uuid)`);
    return { declarations: r.total, technicians: r.technicians, withFiles: r.withFiles, withoutFiles: r.total - r.withFiles };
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
