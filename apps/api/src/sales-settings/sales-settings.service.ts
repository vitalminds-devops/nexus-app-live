import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { tenantForCreate, tenantWhere } from '../common/tenant-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Per-tenant sales reference data. Rows are deactivated, never deleted. */
export type ReferenceModel = 'plan' | 'salesSource' | 'ispProvider' | 'salesTeam' | 'externalAgent' | 'remarkClassification';

const ORDER: Record<ReferenceModel, object> = {
  plan: [{ family: 'asc' }, { name: 'asc' }],
  salesSource: { name: 'asc' },
  ispProvider: { name: 'asc' },
  salesTeam: { name: 'asc' },
  externalAgent: [{ lastName: 'asc' }, { firstName: 'asc' }],
  remarkClassification: [{ parentId: { sort: 'asc', nulls: 'first' } }, { name: 'asc' }],
};

// References some models carry: external agents a team, sub-classifications a parent.
type Refs = { salesTeamId?: string | null; parentId?: string | null };

// The five delegates share this shape; Prisma's own types don't unify across models.
interface Delegate {
  findMany(args: object): Promise<unknown[]>;
  findFirst(args: object): Promise<{ id: string; tenantId: string } | null>;
  create(args: object): Promise<unknown>;
  update(args: object): Promise<unknown>;
}

@Injectable()
export class SalesSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  list(user: AuthUser, model: ReferenceModel, includeInactive = false) {
    return this.delegate(model).findMany({
      where: { AND: [tenantWhere(user)], isActive: includeInactive ? undefined : true },
      orderBy: ORDER[model],
    });
  }

  async create(user: AuthUser, model: ReferenceModel, dto: { tenantId?: string }) {
    const { tenantId: requested, ...fields } = dto;
    const tenantId = tenantForCreate(user, requested);
    await this.checkRefs(tenantId, fields as Refs);
    try {
      return await this.delegate(model).create({ data: { ...fields, tenantId, createdById: user.id, updatedById: user.id } });
    } catch (e) {
      rethrowUniqueViolation(e, 'The name is already in use');
    }
  }

  async update(user: AuthUser, model: ReferenceModel, id: string, dto: object) {
    const row = await this.delegate(model).findFirst({ where: { AND: [{ id }, tenantWhere(user)] } });
    if (!row) throw new NotFoundException();
    await this.checkRefs(row.tenantId, dto as Refs);
    try {
      return await this.delegate(model).update({ where: { id }, data: { ...dto, updatedById: user.id } });
    } catch (e) {
      rethrowUniqueViolation(e, 'The name is already in use');
    }
  }

  private async checkRefs(tenantId: string, refs: Refs) {
    await this.checkTeam(tenantId, refs.salesTeamId);
    // Two levels only, like legacy: a parent must itself be a top-level classification of the tenant.
    if (refs.parentId && !(await this.prisma.remarkClassification.findFirst({ where: { id: refs.parentId, tenantId, parentId: null } }))) {
      throw new BadRequestException('Unknown parent classification');
    }
  }

  /** A sales team reference must point at a team of the same tenant. Also used for users (0011). */
  async checkTeam(tenantId: string, salesTeamId: string | null | undefined) {
    if (!salesTeamId) return;
    const team = await this.prisma.salesTeam.findFirst({ where: { id: salesTeamId, tenantId } });
    if (!team) throw new BadRequestException('Unknown sales team');
  }

  private delegate(model: ReferenceModel): Delegate {
    return this.prisma[model] as unknown as Delegate;
  }
}
