import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { permissionScope, type LeadsSummary } from '@nexus/shared';
import { createHash } from 'node:crypto';
import type { AuthUser } from '../auth/auth-user.js';
import { monthBounds } from '../common/period.js';
import type { TenantQuery } from '../common/tenant-query.js';
import { tenantForCreate, tenantList, tenantWhere } from '../common/tenant-scope.js';
import type { CreateCustomerDto } from '../customers/customers.dto.js';
import { CustomersService } from '../customers/customers.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { JobOrdersService } from '../job-orders/job-orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CloseDealDto, CreateLeadDto, CreateProspectLeadDto, ListLeadsQuery, NewLeadFieldsDto, UpdateLeadDto } from './leads.dto.js';

const INCLUDE = {
  customer: { select: { id: true, firstName: true, lastName: true, mobileNumber: true } },
  jobOrder: { select: { id: true, joNumber: true, status: true, plan: { select: { family: true, name: true } } } },
} as const;
const PUBLIC_LEAD = { include: INCLUDE, omit: { prospectIntentHash: true } } as const;

function prospectBirthday(value: string | null | undefined) {
  if (value == null) return value;
  // Offset-free date-times are interpreted in UTC on every API instance.
  const instant = new Date(/[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value) ? `${value}Z` : value);
  if (Number.isNaN(instant.getTime())) throw new BadRequestException('Invalid birthday');
  return instant.toISOString().slice(0, 10);
}

function prospectIntent(user: AuthUser, customer: CreateCustomerDto, lead: NewLeadFieldsDto) {
  const intent = {
    customer: {
      firstName: customer.firstName,
      lastName: customer.lastName,
      middleName: customer.middleName ?? null,
      birthday: customer.birthday ?? null,
      email: customer.email ?? null,
      mobileNumber: customer.mobileNumber ?? null,
      provinceCode: customer.provinceCode ?? null,
      cityCode: customer.cityCode ?? null,
      barangayCode: customer.barangayCode ?? null,
      street: customer.street ?? null,
      accountNumber: customer.accountNumber ?? null,
      ibasAccountNumber: customer.ibasAccountNumber ?? null,
      orderNumber: customer.orderNumber ?? null,
      creditLimit: customer.creditLimit == null ? null : new Prisma.Decimal(customer.creditLimit).toFixed(2),
      paymentTerms: customer.paymentTerms ?? null,
      taxId: customer.taxId ?? null,
      assignedToId: customer.assignedToId?.toLowerCase() ?? null,
    },
    lead: {
      status: lead.status,
      agentId: (user.role === 'SALES_AGENT' ? user.id : lead.agentId ?? (user.role === 'SALES_SUPPORT' ? user.id : null))?.toLowerCase() ?? null,
      externalAgentId: lead.externalAgentId?.toLowerCase() ?? null,
      existingIspId: lead.existingIspId?.toLowerCase() ?? null,
      remarks: lead.remarks ?? null,
    },
  };
  return createHash('sha256').update(JSON.stringify(intent)).digest('hex');
}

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
    const { birthday, status: _status, ...fields } = dto.customer;
    const customerInput = { ...fields, birthday: prospectBirthday(birthday), status: 'PROSPECT' as const };
    const hash = prospectIntent(user, customerInput, dto.lead);
    const findSaved = (db: Prisma.TransactionClient) => db.lead.findFirst({ where, include: INCLUDE });
    const replay = (saved: NonNullable<Awaited<ReturnType<typeof findSaved>>>) => {
      const { prospectIntentHash, ...result } = saved;
      if (prospectIntentHash !== hash) {
        throw new ConflictException({
          code: 'PROSPECT_SUBMISSION_COMMITTED',
          message: 'The original submission has already been saved. Recover it or start a distinct submission with the current details.',
        });
      }
      return result;
    };
    const previous = await findSaved(this.prisma);
    if (previous) return replay(previous);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const customer = await this.customers.create(user, customerInput, tx);
        return this.createForCustomer(tx, user, customer, dto.lead, { prospectSubmissionId: dto.submissionId, prospectIntentHash: hash });
      });
    } catch (error) {
      // A concurrent replay may have committed first. The losing customer's insert was rolled back.
      if (error instanceof ConflictException || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
        const saved = await findSaved(this.prisma);
        if (saved) return replay(saved);
      }
      throw error;
    }
  }

  async recoverProspect(user: AuthUser, submissionId: string, requestedTenant?: string) {
    const tenantId = tenantForCreate(user, requestedTenant);
    const saved = await this.prisma.lead.findFirst({
      where: { tenantId, createdById: user.id, prospectSubmissionId: submissionId },
      ...PUBLIC_LEAD,
    });
    if (!saved) throw new NotFoundException();
    return saved;
  }

  private async createForCustomer(
    db: Prisma.TransactionClient,
    user: AuthUser,
    customer: { id: string; tenantId: string },
    fields: NewLeadFieldsDto,
    submission?: { prospectSubmissionId: string; prospectIntentHash: string },
  ) {
    const { tenantId, id: customerId } = customer;
    await this.checkRefs(tenantId, fields, db);
    const agentId = await this.jobOrders.resolveAgent(user, tenantId, fields.agentId, db);
    return db.lead.create({
      data: { ...fields, agentId, tenantId, customerId, ...submission, createdById: user.id, updatedById: user.id },
      ...PUBLIC_LEAD,
    });
  }

  async summary(user: AuthUser, q: TenantQuery): Promise<LeadsSummary> {
    const month = await monthBounds(this.prisma, user.tenantId ?? q.tenantId);
    const where = { AND: [this.scope(user), tenantList(user, q.tenantId), { customer: { deletedAt: null } }] } satisfies Prisma.LeadWhereInput;
    const [leads, opportunities, closedThisMonth, lost] = await Promise.all([
      this.prisma.lead.count({ where: { ...where, status: 'LEAD' } }),
      this.prisma.lead.count({ where: { ...where, status: 'OPPORTUNITY' } }),
      this.prisma.lead.count({ where: { ...where, jobOrder: { closedDealAt: { gte: month.start, lt: month.end }, deletedAt: null } } }),
      this.prisma.lead.count({ where: { ...where, status: { in: ['FINANCIAL_CONCERN', 'NOT_INTERESTED', 'CONNECTED_WITH_OTHER_ISP'] } } }),
    ]);
    return { leads, opportunities, closedThisMonth, lost };
  }

  list(user: AuthUser, q: ListLeadsQuery) {
    return this.prisma.lead.findMany({
      where: {
        AND: [this.scope(user), q.after ? { id: { lt: q.after } } : {}],
        status: q.status,
        customerId: q.customerId,
        jobOrderId: q.closed === undefined ? undefined : q.closed === 'true' ? { not: null } : null,
      },
      ...PUBLIC_LEAD,
      orderBy: { id: 'desc' },
      take: Math.min(q.limit ?? 50, 200),
    });
  }

  async get(user: AuthUser, id: string) {
    const lead = await this.prisma.lead.findFirst({ where: { AND: [{ id }, this.scope(user)] }, ...PUBLIC_LEAD });
    if (!lead) throw new NotFoundException();
    return lead;
  }

  async update(user: AuthUser, id: string, dto: UpdateLeadDto) {
    return this.prisma.$transaction(async (tx) => {
      const lead = await this.lockOpenLead(tx, user, id);
      await this.checkRefs(lead.tenantId, dto, tx);
      const agentId = dto.agentId === undefined ? undefined : await this.jobOrders.resolveAgent(user, lead.tenantId, dto.agentId, tx);
      return tx.lead.update({ where: { id }, data: { ...dto, agentId, updatedById: user.id }, ...PUBLIC_LEAD });
    });
  }

  /** Close deal: creates the ACTIVATION job order and links it, in one transaction. A lead closes once. */
  async closeDeal(user: AuthUser, id: string, dto: CloseDealDto) {
    return this.prisma.$transaction(async (tx) => {
      const lead = await this.lockOpenLead(tx, user, id);
      const jo = await this.jobOrders.create(
        user,
        { ...dto, type: 'ACTIVATION', customerId: lead.customerId, externalAgentId: lead.externalAgentId ?? undefined },
        { tx, leadClose: { agentId: lead.agentId } },
      );
      return tx.lead.update({ where: { id }, data: { jobOrderId: jo.id, updatedById: user.id }, ...PUBLIC_LEAD });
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
