import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { tenantForCreate, tenantWhere } from '../common/tenant-scope.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Per-tenant reference data (sales, dispatch, warehouse). Rows are deactivated, never deleted. */
export type ReferenceModel =
  | 'plan'
  | 'salesSource'
  | 'ispProvider'
  | 'salesTeam'
  | 'externalAgent'
  | 'remarkClassification'
  | 'unit'
  | 'category'
  | 'stockLocation'
  | 'material'
  | 'tool'
  | 'logOption';

const ORDER: Record<ReferenceModel, object> = {
  plan: [{ family: 'asc' }, { name: 'asc' }],
  salesSource: { name: 'asc' },
  ispProvider: { name: 'asc' },
  salesTeam: { name: 'asc' },
  externalAgent: [{ lastName: 'asc' }, { firstName: 'asc' }],
  remarkClassification: [{ parentId: { sort: 'asc', nulls: 'first' } }, { name: 'asc' }],
  unit: { name: 'asc' },
  category: { name: 'asc' },
  stockLocation: [{ type: 'asc' }, { name: 'asc' }],
  material: { code: 'asc' },
  tool: { name: 'asc' },
  logOption: [{ kind: 'asc' }, { name: 'asc' }],
};

/** Reference fields some models carry, and the model each must point at within the same tenant. */
const REF_MODELS = { salesTeamId: 'salesTeam', unitId: 'unit', categoryId: 'category', stockLocationId: 'stockLocation' } as const;
type Refs = Partial<Record<keyof typeof REF_MODELS | 'parentId', string | null>> & { technicalActionIds?: string[]; nonTechnicalActionIds?: string[] };

// The delegates share this shape; Prisma's own types don't unify across models.
interface Delegate {
  findMany(args: object): Promise<unknown[]>;
  findFirst(args: object): Promise<{ id: string; tenantId: string } | null>;
  create(args: object): Promise<unknown>;
  update(args: object): Promise<unknown>;
}

@Injectable()
export class ReferenceDataService {
  constructor(private readonly prisma: PrismaService) {}

  list(user: AuthUser, model: ReferenceModel, includeInactive = false, scope: { tenantId?: string } = tenantWhere(user)) {
    return this.delegate(model).findMany({
      where: { AND: [scope], isActive: includeInactive ? undefined : true },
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
      rethrowUniqueViolation(e, 'The name or code is already in use');
    }
  }

  async update(user: AuthUser, model: ReferenceModel, id: string, dto: object) {
    const row = await this.delegate(model).findFirst({ where: { AND: [{ id }, tenantWhere(user)] } });
    if (!row) throw new NotFoundException();
    await this.checkRefs(row.tenantId, dto as Refs);
    try {
      return await this.delegate(model).update({ where: { id }, data: { ...dto, updatedById: user.id } });
    } catch (e) {
      rethrowUniqueViolation(e, 'The name or code is already in use');
    }
  }

  private async checkRefs(tenantId: string, refs: Refs) {
    for (const [field, model] of Object.entries(REF_MODELS) as [keyof typeof REF_MODELS, ReferenceModel][]) {
      await this.checkRef(tenantId, model, refs[field]);
    }
    // Two levels only, like legacy: a parent must itself be a top-level classification of the tenant.
    if (refs.parentId && !(await this.prisma.remarkClassification.findFirst({ where: { id: refs.parentId, tenantId, parentId: null } }))) {
      throw new BadRequestException('Unknown parent classification');
    }
    // A concern's allowed actions must be ACTION options of the same tenant.
    const actionIds = [...(refs.technicalActionIds ?? []), ...(refs.nonTechnicalActionIds ?? [])];
    if (actionIds.length) {
      const found = await this.prisma.logOption.count({ where: { id: { in: actionIds }, tenantId, kind: 'ACTION' } });
      if (found !== new Set(actionIds).size) throw new BadRequestException('Unknown action');
    }
  }

  /** A reference (sales team, unit, stock location…) must point at a row of the same tenant. Also used by users and crews. */
  async checkRef(tenantId: string, model: ReferenceModel, id: string | null | undefined, db: Prisma.TransactionClient = this.prisma) {
    if (id && !(await this.delegate(model, db).findFirst({ where: { id, tenantId } }))) {
      throw new BadRequestException(`Unknown ${model}`);
    }
  }

  private delegate(model: ReferenceModel, db: Prisma.TransactionClient = this.prisma): Delegate {
    return db[model] as unknown as Delegate;
  }
}
