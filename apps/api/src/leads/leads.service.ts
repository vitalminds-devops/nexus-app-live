import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { permissionScope } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { tenantWhere } from '../common/tenant-scope.js';
import { CustomersService } from '../customers/customers.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { JobOrdersService } from '../job-orders/job-orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CloseDealDto, CreateLeadDto, ListLeadsQuery, UpdateLeadDto } from './leads.dto.js';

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

  async create(user: AuthUser, dto: CreateLeadDto) {
    const customer = await this.customers.get(user, dto.customerId).catch(() => {
      throw new BadRequestException('Unknown customer');
    });
    await this.checkRefs(customer.tenantId, dto);
    const agentId = await this.jobOrders.resolveAgent(user, customer.tenantId, dto.agentId);
    return this.prisma.lead.create({
      data: { ...dto, agentId, tenantId: customer.tenantId, createdById: user.id, updatedById: user.id },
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
    const lead = await this.get(user, id);
    if (lead.jobOrderId) throw new ConflictException('The lead is already a close deal; work on its job order');
    await this.checkRefs(lead.tenantId, dto);
    const agentId = dto.agentId === undefined ? undefined : await this.jobOrders.resolveAgent(user, lead.tenantId, dto.agentId);
    return this.prisma.lead.update({ where: { id }, data: { ...dto, agentId, updatedById: user.id }, include: INCLUDE });
  }

  /** Close deal: creates the ACTIVATION job order and links it, in one transaction. A lead closes once. */
  async closeDeal(user: AuthUser, id: string, dto: CloseDealDto) {
    const lead = await this.get(user, id);
    if (lead.jobOrderId) throw new ConflictException('The lead is already a close deal');
    await this.jobOrders.create(
      user,
      {
        ...dto,
        type: 'ACTIVATION',
        customerId: lead.customerId,
        agentId: lead.agentId ?? undefined,
        externalAgentId: lead.externalAgentId ?? undefined,
      },
      async (tx, jo) => {
        const { count } = await tx.lead.updateMany({ where: { id, jobOrderId: null }, data: { jobOrderId: jo.id, updatedById: user.id } });
        if (count === 0) throw new ConflictException('The lead is already a close deal');
      },
    );
    return this.get(user, id);
  }

  /** SALES read scope (0003): "own" = leads the caller owns as agent or created. */
  private scope(user: AuthUser): Prisma.LeadWhereInput {
    if (permissionScope(user.role, 'SALES', 'R') !== 'own') return tenantWhere(user);
    return { AND: [tenantWhere(user), { OR: [{ agentId: user.id }, { createdById: user.id }] }] };
  }

  private async checkRefs(tenantId: string, dto: { externalAgentId?: string | null; existingIspId?: string | null }) {
    if (dto.externalAgentId && !(await this.prisma.externalAgent.findFirst({ where: { id: dto.externalAgentId, tenantId, isActive: true } }))) {
      throw new BadRequestException('Unknown external agent');
    }
    if (dto.existingIspId && !(await this.prisma.ispProvider.findFirst({ where: { id: dto.existingIspId, tenantId, isActive: true } }))) {
      throw new BadRequestException('Unknown ISP provider');
    }
  }
}
