import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { permissionScope } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { tenantForCreate, tenantWhere } from '../common/tenant-scope.js';
import { CustomersService } from '../customers/customers.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { JobOrdersService } from '../job-orders/job-orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CloseDealDto, CreateLeadDto, CreateProspectLeadDto, ListLeadsQuery, NewLeadFieldsDto, UpdateLeadDto } from './leads.dto.js';

const INCLUDE = {
  customer: { select: { id: true, firstName: true, lastName: true, mobileNumber: true } },
  jobOrder: { select: { id: true, joNumber: true, status: true, plan: { select: { family: true, name: true } } } },
} as const;

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customers: CustomersService,
    private readonly jobOrders: JobOrdersService,
  ) {}

  async create(user: AuthUser, { customerId, ...fields }: CreateLeadDto) {
    const customer = await this.customers.get(user, customerId).catch(() => {
      throw new BadRequestException('Unknown customer');
    });
    return this.createForCustomer(this.prisma, user, customer, fields);
  }

  async createProspect(user: AuthUser, dto: CreateProspectLeadDto) {
    const tenantId = tenantForCreate(user, dto.customer.tenantId);
    const where = { tenantId, createdById: user.id, prospectSubmissionId: dto.submissionId };
    const findSaved = (db: Prisma.TransactionClient) => db.lead.findFirst({ where, include: INCLUDE });
    try {
      return await this.prisma.$transaction(async (tx) => {
        const saved = await findSaved(tx);
        if (saved) return saved;
        const customer = await this.customers.create(user, { ...dto.customer, status: 'PROSPECT' }, tx);
        return this.createForCustomer(tx, user, customer, dto.lead, dto.submissionId);
      });
    } catch (error) {
      // A concurrent replay may have committed first. The losing customer's insert was rolled back.
      if (error instanceof ConflictException || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
        const saved = await findSaved(this.prisma);
        if (saved) return saved;
      }
      throw error;
    }
  }

  private async createForCustomer(
    db: Prisma.TransactionClient,
    user: AuthUser,
    customer: { id: string; tenantId: string },
    fields: NewLeadFieldsDto,
    prospectSubmissionId?: string,
  ) {
    const { tenantId, id: customerId } = customer;
    await this.checkRefs(tenantId, fields, db);
    const agentId = await this.jobOrders.resolveAgent(user, tenantId, fields.agentId, db);
    return db.lead.create({
      data: { ...fields, agentId, tenantId, customerId, prospectSubmissionId, createdById: user.id, updatedById: user.id },
      include: INCLUDE,
    });
  }

  list(user: AuthUser, q: ListLeadsQuery) {
    return this.prisma.lead.findMany({
      where: {
        AND: [this.scope(user), q.after ? { id: { lt: q.after } } : {}],
        status: q.status,
        customerId: q.customerId,
        jobOrderId: q.closed === undefined ? undefined : q.closed === 'true' ? { not: null } : null,
      },
      include: INCLUDE,
      orderBy: { id: 'desc' },
      take: Math.min(q.limit ?? 50, 200),
    });
  }

  async get(user: AuthUser, id: string) {
    const lead = await this.prisma.lead.findFirst({ where: { AND: [{ id }, this.scope(user)] }, include: INCLUDE });
    if (!lead) throw new NotFoundException();
    return lead;
  }

  async update(user: AuthUser, id: string, dto: UpdateLeadDto) {
    return this.prisma.$transaction(async (tx) => {
      const lead = await this.lockOpenLead(tx, user, id);
      await this.checkRefs(lead.tenantId, dto, tx);
      const agentId = dto.agentId === undefined ? undefined : await this.jobOrders.resolveAgent(user, lead.tenantId, dto.agentId, tx);
      return tx.lead.update({ where: { id }, data: { ...dto, agentId, updatedById: user.id }, include: INCLUDE });
    });
  }

  /** Close deal: creates the ACTIVATION job order and links it, in one transaction. A lead closes once. */
  async closeDeal(user: AuthUser, id: string, dto: CloseDealDto) {
    return this.prisma.$transaction(async (tx) => {
      const lead = await this.lockOpenLead(tx, user, id);
      const jo = await this.jobOrders.create(
        user,
        { ...dto, type: 'ACTIVATION', customerId: lead.customerId, externalAgentId: lead.externalAgentId ?? undefined },
        undefined,
        { tx, agentId: lead.agentId },
      );
      return tx.lead.update({ where: { id }, data: { jobOrderId: jo.id, updatedById: user.id }, include: INCLUDE });
    });
  }

  private async lockOpenLead(tx: Prisma.TransactionClient, user: AuthUser, id: string) {
    const where = { AND: [{ id }, this.scope(user)] };
    const visible = await tx.lead.findFirst({ where, select: { tenantId: true } });
    if (!visible) throw new NotFoundException();
    await tx.$queryRaw`SELECT id FROM leads WHERE id = ${id}::uuid AND tenant_id = ${visible.tenantId}::uuid FOR UPDATE`;
    // Ownership and lifecycle may have changed while waiting for the lock.
    const lead = await tx.lead.findFirst({ where });
    if (!lead) throw new NotFoundException();
    if (lead.jobOrderId) throw new ConflictException('The lead is already a close deal; work on its job order');
    return lead;
  }

  /** SALES read scope (0003): "own" = leads the caller owns as agent or created. */
  private scope(user: AuthUser): Prisma.LeadWhereInput {
    if (permissionScope(user.role, 'SALES', 'R') !== 'own') return tenantWhere(user);
    return { AND: [tenantWhere(user), { OR: [{ agentId: user.id }, { createdById: user.id }] }] };
  }

  private async checkRefs(tenantId: string, dto: { externalAgentId?: string | null; existingIspId?: string | null }, db: Prisma.TransactionClient) {
    if (dto.externalAgentId && !(await db.externalAgent.findFirst({ where: { id: dto.externalAgentId, tenantId, isActive: true } }))) {
      throw new BadRequestException('Unknown external agent');
    }
    if (dto.existingIspId && !(await db.ispProvider.findFirst({ where: { id: dto.existingIspId, tenantId, isActive: true } }))) {
      throw new BadRequestException('Unknown ISP provider');
    }
  }
}
