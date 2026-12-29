import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { BusinessCenterSummary, LogOptionKind, SurveyType } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { monthBounds } from '../common/period.js';
import type { TenantQuery } from '../common/tenant-query.js';
import { tenantList, tenantWhere } from '../common/tenant-scope.js';
import { Prisma, type CommunicationLog, type JobOrderStatus, type JobOrderType } from '../generated/prisma/client.js';
import { JobOrdersService } from '../job-orders/job-orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateCommunicationLogDto,
  CreateCxLogDto,
  CreateInquiryDto,
  CreateOutboundCallDto,
  CreateSurveyCallDto,
  EligibleSurveyQuery,
  ListLogsQuery,
  UpdateCommunicationLogDto,
} from './business-center.dto.js';
import { communicationError } from './communication-rules.js';

const PERSON = { select: { id: true, firstName: true, lastName: true } } as const;
const CUSTOMER = { select: { id: true, firstName: true, lastName: true, accountNumber: true, status: true } } as const;
const OPTION = { select: { id: true, name: true } } as const;

/** Job orders a survey of each type may be about (legacy eligible-job-orders query, now enforced on create). */
const SURVEY_ELIGIBLE: Record<SurveyType, { type: JobOrderType; status: JobOrderStatus[] }> = {
  PIS: { type: 'ACTIVATION', status: ['FOC_INSTALLED', 'ACTIVATED'] },
  PRS: { type: 'REPAIR', status: ['RESOLVED'] },
};

/** Business center logs (CRM F8–F12). Actors come from the session (CRM D9); lists are paged on the server (D16, D17). */
@Injectable()
export class BusinessCenterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobOrders: JobOrdersService,
  ) {}

  // ---- Inbound communication logs ----

  listCommunicationLogs(user: AuthUser, q: ListLogsQuery) {
    const page = this.page(user, q);
    return this.prisma.communicationLog.findMany({
      ...page,
      where: { ...page.where, status: q.status },
      include: {
        customer: CUSTOMER,
        channel: OPTION,
        concern: OPTION,
        action: OPTION,
        jobOrder: { select: { id: true, joNumber: true, type: true, status: true } },
        createdBy: PERSON,
      },
    });
  }

  /** One block of four numbers per Business center sub-page, for the month in the tenant's timezone. Aggregated in SQL. */
  async summary(user: AuthUser, q: TenantQuery): Promise<BusinessCenterSummary> {
    const { start, end } = await monthBounds(this.prisma, user.tenantId ?? q.tenantId);
    const tenant = tenantList(user, q.tenantId);
    const inMonth = (column: string) => ({ AND: [tenant], [column]: { gte: start, lt: end } });
    const tenantId = tenant.tenantId ?? null;
    const [comm, withJobOrder, calls, surveys, cx, [cxCustomers], inquiryMonth, inquiryTotal] = await Promise.all([
      this.prisma.communicationLog.groupBy({ by: ['status'], where: inMonth('startedAt'), _count: { _all: true } }),
      this.prisma.communicationLog.count({ where: { ...inMonth('startedAt'), jobOrderId: { not: null } } }),
      this.prisma.outboundCallLog.groupBy({ by: ['callType', 'callStatus'], where: inMonth('calledAt'), _count: { _all: true } }),
      this.prisma.surveyCallLog.groupBy({ by: ['type', 'callStatus'], where: inMonth('calledAt'), _count: { _all: true } }),
      this.prisma.customerExperienceLog.groupBy({ by: ['surveyType'], where: inMonth('occurredAt'), _count: { _all: true } }),
      this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
        SELECT count(DISTINCT customer_id)::int AS n FROM customer_experience_logs
        WHERE (${tenantId}::uuid IS NULL OR tenant_id = ${tenantId}::uuid) AND occurred_at >= ${start} AND occurred_at < ${end}`),
      this.prisma.inquiry.groupBy({ by: ['type'], where: inMonth('occurredAt'), _count: { _all: true } }),
      this.prisma.inquiry.count({ where: { AND: [tenant] } }),
    ]);
    const sum = <T extends { _count: { _all: number } }>(rows: T[], f: (r: T) => boolean = () => true) =>
      rows.filter(f).reduce((t, r) => t + r._count._all, 0);
    return {
      communicationLogs: {
        thisMonth: sum(comm),
        open: sum(comm, (r) => r.status !== 'RESOLVED'),
        resolved: sum(comm, (r) => r.status === 'RESOLVED'),
        withJobOrder,
      },
      outboundCalls: { thisMonth: sum(calls), ads: sum(calls, (r) => r.callType === 'ADS'), pds: sum(calls, (r) => r.callType === 'PDS'), contacted: sum(calls, (r) => r.callStatus === 'CONTACTED') },
      surveys: { thisMonth: sum(surveys), pis: sum(surveys, (r) => r.type === 'PIS'), prs: sum(surveys, (r) => r.type === 'PRS'), contacted: sum(surveys, (r) => r.callStatus === 'CONTACTED') },
      cxLogs: { thisMonth: sum(cx), customers: cxCustomers.n, pis: sum(cx, (r) => r.surveyType === 'PIS'), prs: sum(cx, (r) => r.surveyType === 'PRS') },
      inquiries: { thisMonth: sum(inquiryMonth), client: sum(inquiryMonth, (r) => r.type === 'CLIENT'), nonClient: sum(inquiryMonth, (r) => r.type === 'NON_CLIENT'), total: inquiryTotal },
    };
  }

  async createCommunicationLog(user: AuthUser, dto: CreateCommunicationLogDto) {
    const { jobOrder, ...fields } = dto;
    const customer = await this.customer(user, dto.customerId);
    await this.checkCommunication(customer.tenantId, fields);
    const data = { ...fields, tenantId: customer.tenantId, createdById: user.id, updatedById: user.id };
    if (fields.status !== 'FOR_JO') {
      if (jobOrder) throw new BadRequestException('Only a FOR_JO log opens a job order');
      return this.prisma.communicationLog.create({ data });
    }
    if (!jobOrder) throw new BadRequestException('A FOR_JO log needs the job order to open');
    // One transaction for the JO and the log (CRM D5: legacy inserted them on separate pool connections).
    let log!: CommunicationLog;
    await this.jobOrders.create(user, { ...jobOrder, customerId: customer.id }, {
      onCreated: async (tx, jo) => {
        log = await tx.communicationLog.create({ data: { ...data, jobOrderId: jo.id } });
      },
    });
    return log;
  }

  updateCommunicationLog(user: AuthUser, id: string, dto: UpdateCommunicationLogDto) {
    return this.prisma.$transaction(async (tx) => {
      const scope = tenantWhere(user);
      const tenantFilter = scope.tenantId === undefined ? Prisma.empty : Prisma.sql`AND tenant_id = ${scope.tenantId}::uuid`;
      // Edits and conversions both lock the row before reading it.
      const [locked] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM communication_logs WHERE id = ${id}::uuid ${tenantFilter} FOR UPDATE`;
      if (!locked) throw new NotFoundException();
      const where = { id, AND: [scope] };
      const log = await tx.communicationLog.findUniqueOrThrow({ where });
      const { jobOrder, ...fields } = dto;
      // Absent DTO fields must preserve stored values, while explicit nulls remain edits.
      const merged = { ...log, ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) };
      if (log.jobOrderId && jobOrder) throw new ConflictException('The log already opened a job order');
      if (log.jobOrderId && merged.status !== 'FOR_JO') throw new ConflictException('The log opened a job order; resolve it there');
      await this.checkCommunication(log.tenantId, merged, tx);
      const data = { ...fields, updatedById: user.id };

      if (merged.status !== 'FOR_JO' || log.jobOrderId) {
        if (jobOrder) throw new BadRequestException('Only a log becoming FOR_JO opens a job order');
        return tx.communicationLog.update({ where, data });
      }
      if (!jobOrder) throw new BadRequestException('A FOR_JO log needs the job order to open');
      const jo = await this.jobOrders.create(user, { ...jobOrder, customerId: log.customerId }, { tx });
      return tx.communicationLog.update({ where, data: { ...data, jobOrderId: jo.id } });
    });
  }

  private async checkCommunication(
    tenantId: string,
    f: { channelId: string; concernId: string; actionId?: string | null; serviceType: CreateCommunicationLogDto['serviceType']; status: CreateCommunicationLogDto['status']; startedAt: Date; endedAt?: Date | null },
    db: Prisma.TransactionClient = this.prisma,
  ) {
    if (f.endedAt && f.endedAt < f.startedAt) throw new BadRequestException('endedAt cannot be earlier than startedAt');
    await this.option(tenantId, 'CHANNEL', f.channelId, db);
    const concern = await this.option(tenantId, 'CONCERN', f.concernId, db);
    const action = f.actionId ? await this.option(tenantId, 'ACTION', f.actionId, db) : null;
    const error = communicationError(f.serviceType, f.status, concern, action);
    if (error) throw new BadRequestException(error);
  }

  // ---- Outbound ADS/PDS call-outs ----

  listOutboundCalls(user: AuthUser, q: ListLogsQuery) {
    return this.prisma.outboundCallLog.findMany({ ...this.page(user, q), include: { customer: CUSTOMER, createdBy: PERSON } });
  }

  async createOutboundCall(user: AuthUser, dto: CreateOutboundCallDto) {
    this.denyInboundOnly(user);
    const customer = await this.customer(user, dto.customerId);
    if (customer.status !== dto.callType) throw new ConflictException(`The customer is ${customer.status}, not ${dto.callType}`);
    if (dto.endedAt && dto.endedAt < dto.calledAt) throw new BadRequestException('endedAt cannot be earlier than calledAt');
    return this.prisma.outboundCallLog.create({ data: { ...dto, tenantId: customer.tenantId, createdById: user.id } });
  }

  // ---- Surveys (PIS / PRS) ----

  listSurveys(user: AuthUser, q: ListLogsQuery) {
    return this.prisma.surveyCallLog.findMany({
      ...this.page(user, q),
      include: { customer: CUSTOMER, jobOrder: { select: { id: true, joNumber: true, type: true, status: true } }, createdBy: PERSON },
    });
  }

  /** Job orders still waiting for a survey of this type. */
  eligibleForSurvey(user: AuthUser, { type, after, limit }: EligibleSurveyQuery) {
    return this.prisma.jobOrder.findMany({
      where: {
        AND: [tenantWhere(user), after ? { id: { lt: after } } : {}],
        type: SURVEY_ELIGIBLE[type].type,
        status: { in: SURVEY_ELIGIBLE[type].status },
        deletedAt: null,
        surveys: { none: { type } },
      },
      select: { id: true, joNumber: true, type: true, status: true, completedAt: true, customer: CUSTOMER },
      orderBy: { id: 'desc' },
      take: Math.min(limit ?? 200, 200),
    });
  }

  async createSurvey(user: AuthUser, dto: CreateSurveyCallDto) {
    this.denyInboundOnly(user);
    const jo = await this.prisma.jobOrder.findFirst({ where: { AND: [{ id: dto.jobOrderId }, tenantWhere(user)], deletedAt: null } });
    if (!jo) throw new BadRequestException('Unknown job order');
    const eligible = SURVEY_ELIGIBLE[dto.type];
    if (jo.type !== eligible.type || !eligible.status.includes(jo.status)) throw new ConflictException(`This job order is not eligible for ${dto.type}`);
    // CRM D19: ratings exist exactly when the customer was reached.
    const contacted = dto.callStatus === 'CONTACTED';
    if (contacted !== (dto.ratings !== undefined)) throw new BadRequestException('Ratings are required when contacted, and only then');
    if (contacted && dto.ratings!.length !== 9) throw new BadRequestException('Nine ratings are required');
    if (dto.endedAt && dto.endedAt < dto.calledAt) throw new BadRequestException('endedAt cannot be earlier than calledAt');
    try {
      return await this.prisma.surveyCallLog.create({
        data: { ...dto, ratings: dto.ratings ?? [], customerId: jo.customerId, tenantId: jo.tenantId, createdById: user.id },
      });
    } catch (e) {
      rethrowUniqueViolation(e, `This job order already has a ${dto.type} survey`);
    }
  }

  // ---- CX logs ----

  listCxLogs(user: AuthUser, q: ListLogsQuery) {
    return this.prisma.customerExperienceLog.findMany({ ...this.page(user, q), include: { customer: CUSTOMER, category: OPTION, createdBy: PERSON } });
  }

  async createCxLog(user: AuthUser, dto: CreateCxLogDto) {
    this.denyInboundOnly(user);
    const customer = await this.customer(user, dto.customerId);
    await this.option(customer.tenantId, 'CX_CATEGORY', dto.categoryId);
    return this.prisma.customerExperienceLog.create({ data: { ...dto, tenantId: customer.tenantId, createdById: user.id } });
  }

  // ---- Inquiries ----

  listInquiries(user: AuthUser, q: ListLogsQuery) {
    return this.prisma.inquiry.findMany({ ...this.page(user, q), include: { customer: CUSTOMER, createdBy: PERSON } });
  }

  async createInquiry(user: AuthUser, dto: CreateInquiryDto) {
    this.denyInboundOnly(user);
    if (dto.type === 'CLIENT') {
      if (!dto.customerId || dto.name) throw new BadRequestException('A client inquiry names a customer, not a name');
      const customer = await this.customer(user, dto.customerId);
      return this.prisma.inquiry.create({ data: { ...dto, tenantId: customer.tenantId, createdById: user.id } });
    }
    if (!dto.name || dto.customerId) throw new BadRequestException('A non-client inquiry has a name, not a customer');
    // Non-client inquiries have no customer to take the tenant from; SUPER_ADMIN has no tenant of their own.
    if (!user.tenantId) throw new BadRequestException('A non-client inquiry needs a tenant user');
    return this.prisma.inquiry.create({ data: { ...dto, tenantId: user.tenantId, createdById: user.id } });
  }

  // ---- helpers ----

  /** 0003: Dispatch may log inbound contacts only. */
  private denyInboundOnly(user: AuthUser) {
    if (user.role === 'DISPATCH') throw new ForbiddenException();
  }

  private async customer(user: AuthUser, id: string) {
    const customer = await this.prisma.customer.findFirst({ where: { AND: [{ id }, tenantWhere(user)], deletedAt: null } });
    if (!customer) throw new BadRequestException('Unknown customer');
    return customer;
  }

  /** An active vocabulary row of the given kind in the tenant. */
  private async option(tenantId: string, kind: LogOptionKind, id: string, db: Prisma.TransactionClient = this.prisma) {
    const option = await db.logOption.findFirst({ where: { id, tenantId, kind, isActive: true } });
    if (!option) throw new BadRequestException(`Unknown ${kind.toLowerCase().replace('_', ' ')}`);
    return option;
  }

  private page(user: AuthUser, q: ListLogsQuery) {
    return {
      where: { AND: [tenantWhere(user), q.after ? { id: { lt: q.after } } : {}], customerId: q.customerId } satisfies Prisma.CommunicationLogWhereInput,
      orderBy: { id: 'desc' as const },
      take: Math.min(q.limit ?? 50, 200),
    };
  }
}
