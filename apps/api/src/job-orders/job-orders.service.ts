import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { canManageJobOrderHold, CREATE_DISPATCH_ROLES, CREATE_SALES_ROLES, HOLD_REASON_STATUSES, JOB_ORDER_NUMBER_PREFIX, permissionScope, type JobOrdersSummary, type Role } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { monthBounds } from '../common/period.js';
import type { TenantQuery } from '../common/tenant-query.js';
import { tenantList, tenantWhere } from '../common/tenant-scope.js';
import { FilesService } from '../files/files.service.js';
import type { JobOrder, JobOrderStatus, Prisma } from '../generated/prisma/client.js';
import { LocationsService } from '../locations/locations.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { closeDispatch, recordDispatch, resolveCrew, type CrewInput } from './dispatches.js';
import type { CreateJobOrderDto, HoldDto, ListJobOrdersQuery, TransitionDto, UpdateJobOrderDispatchDto } from './job-orders.dto.js';
import { businessDay, nextNumber } from './numbers.js';
import { allowedTargets, findTransition, TransitionError, type TransitionInput } from './transitions.js';

const ADMINS: readonly Role[] = ['SUPER_ADMIN', 'ADMIN'];
const SALES_ROLES: readonly Role[] = ['SALES_SUPPORT', 'SALES_AGENT'];

const CUSTOMER_SUMMARY = { select: { id: true, firstName: true, lastName: true, accountNumber: true, status: true } } as const;
const OPEN_ATTEMPT = { where: { statusAtEnd: null }, select: { id: true, dispatchedAt: true, dispatchDate: true } } as const;
const JOB_ORDER_READ = { customer: CUSTOMER_SUMMARY, dispatches: OPEN_ATTEMPT } as const;

function withOpenDispatchId<T extends { dispatches: { id: string }[] }>({ dispatches, ...jo }: T) {
  return { ...jo, openDispatchId: dispatches.length === 1 ? dispatches[0]!.id : null };
}

@Injectable()
export class JobOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly locations: LocationsService,
  ) {}

  /** Callbacks and lead closes share the transaction that writes the order and its initial history. */
  async create(
    user: AuthUser,
    dto: CreateJobOrderDto,
    options: {
      tx?: Prisma.TransactionClient;
      onCreated?: (tx: Prisma.TransactionClient, jo: JobOrder) => Promise<unknown>;
      leadClose?: { agentId: string | null };
    } = {},
  ) {
    const { tx: transaction, onCreated, leadClose } = options;
    const db = transaction ?? this.prisma;
    const customer = await db.customer.findFirst({
      where: { AND: [{ id: dto.customerId }, tenantWhere(user)], deletedAt: null },
      include: { tenant: true },
    });
    if (!customer) throw new BadRequestException('Unknown customer');
    const tenant = customer.tenant;

    // Close deals start in Sales; everything else, and instant installs, start in Dispatch.
    const activation = dto.type === 'ACTIVATION';
    if (dto.instantInstall && !activation) throw new BadRequestException('Only an activation can be an instant install');
    const salesDeal = activation && !dto.instantInstall;
    if (!(salesDeal ? CREATE_SALES_ROLES : CREATE_DISPATCH_ROLES).includes(user.role)) throw new ForbiddenException();
    const status: JobOrderStatus = salesDeal ? 'FOR_VERIFICATION' : 'FOR_DISPATCH';

    // An instant install needs what a close deal needs, except the closed-at time and the lead window (0002, 2026-12-02).
    if (activation) {
      const required = salesDeal ? (['planId', 'installationType', 'salesSourceId', 'closedDealAt'] as const) : (['planId', 'installationType', 'salesSourceId'] as const);
      const missing = required.filter((k) => !dto[k]);
      if (missing.length) throw new BadRequestException(`Required for ${salesDeal ? 'a close deal' : 'an instant install'}: ${missing.join(', ')}`);
    }
    if (salesDeal) this.checkLeadWindow(tenant);
    const plan = await this.activePlan(tenant.id, dto.planId, db);
    await this.checkSalesSource(user, tenant.id, dto.salesSourceId, db);
    if (dto.externalAgentId) {
      const agent = await db.externalAgent.findFirst({ where: { id: dto.externalAgentId, tenantId: tenant.id, isActive: true } });
      if (!agent) throw new BadRequestException('Unknown external agent');
    }
    if (activation && plan) {
      // 0002: KYC files are required on the server; which ones is the plan's setting.
      const missing = await this.files.missingKyc(customer.id, plan.requiredKycKinds, db);
      if (missing.length) throw new BadRequestException(`Missing KYC files: ${missing.join(', ')}`);
    }

    if (leadClose?.agentId) await this.resolveAgent(user, tenant.id, leadClose.agentId, db);
    const agentId = leadClose ? leadClose.agentId : await this.resolveAgent(user, tenant.id, dto.agentId, db);
    const { serviceProvinceCode: provinceCode, serviceCityCode: cityCode, serviceBarangayCode: barangayCode } = dto;
    const address = provinceCode || cityCode || barangayCode ? await this.locations.resolve(tenant.id, { provinceCode, cityCode, barangayCode }, db) : customer;
    const now = new Date();
    const write = async (tx: Prisma.TransactionClient) => {
      const joNumber = await nextNumber(tx, tenant.id, JOB_ORDER_NUMBER_PREFIX[dto.type], businessDay(now, tenant.timezone));
      const jo = await tx.jobOrder.create({
        data: {
          ...dto,
          agentId,
          tenantId: tenant.id,
          joNumber,
          status,
          source: dto.source ?? 'INTERNAL',
          joAt: now,
          serviceProvince: address.province,
          serviceCity: address.city,
          serviceBarangay: address.barangay,
          serviceProvinceCode: address.provinceCode,
          serviceCityCode: address.cityCode,
          serviceBarangayCode: address.barangayCode,
          serviceStreet: dto.serviceStreet ?? customer.street,
          createdById: user.id,
          updatedById: user.id,
        },
      });
      await tx.jobOrderStatusHistory.create({
        data: { tenantId: tenant.id, jobOrderId: jo.id, toStatus: status, origin: 'NEXUS', createdById: user.id, createdAt: now },
      });
      await onCreated?.(tx, jo);
      return jo;
    };
    try {
      return await (transaction ? write(transaction) : this.prisma.$transaction(write));
    } catch (e) {
      rethrowUniqueViolation(e, 'Job order number collision, retry');
    }
  }

  async list(user: AuthUser, q: ListJobOrdersQuery) {
    const orders = await this.prisma.jobOrder.findMany({
      where: {
        AND: [this.scope(user), q.after ? { id: { lt: q.after } } : {}],
        status: q.status,
        holdReason: q.holdReason,
        type: q.type,
        customerId: q.customerId,
        deletedAt: null,
      },
      include: JOB_ORDER_READ,
      orderBy: { id: 'desc' },
      take: Math.min(q.limit ?? 50, 200),
    });
    // The caller's allowed moves ride along so the list can offer the next step without a read per row.
    return orders.map((o) => ({ ...withOpenDispatchId(o), allowedMoves: allowedTargets(o, user.role) }));
  }

  /** Job orders per status in the caller's read scope, for the counts on the pipeline tabs. */
  async counts(user: AuthUser): Promise<Partial<Record<JobOrderStatus, number>>> {
    const rows = await this.prisma.jobOrder.groupBy({ by: ['status'], where: { AND: [this.scope(user)], deletedAt: null }, _count: { _all: true } });
    return Object.fromEntries(rows.map((r) => [r.status, r._count._all]));
  }

  /** The four numbers of the job-order KPI strip, in the caller's read scope. */
  async summary(user: AuthUser, q: TenantQuery): Promise<JobOrdersSummary> {
    const month = await monthBounds(this.prisma, user.tenantId ?? q.tenantId);
    const base = { AND: [this.scope(user), tenantList(user, q.tenantId)], deletedAt: null };
    const inStatus = (status: JobOrderStatus[]) => this.prisma.jobOrder.count({ where: { ...base, status: { in: status } } });
    const [toVerify, forDispatch, inField, activatedThisMonth] = await Promise.all([
      inStatus(['FOR_VERIFICATION', 'FOR_VALIDATION', 'FOR_CONFIRMATION']),
      inStatus(['FOR_DISPATCH']),
      inStatus(['DISPATCHED', 'PENDING', 'RESCHEDULED', 'OVERSPAN', 'FULL_NAP', 'FOC_INSTALLED']),
      this.prisma.jobOrder.count({ where: { ...base, status: 'ACTIVATED', activatedAt: { gte: month.start, lt: month.end } } }),
    ]);
    return { toVerify, forDispatch, inField, activatedThisMonth };
  }

  async get(user: AuthUser, id: string) {
    return withOpenDispatchId(await this.readOrder(user, id, this.prisma));
  }

  private async readOrder(user: AuthUser, id: string, db: Prisma.TransactionClient) {
    const jo = await db.jobOrder.findFirst({
      where: { AND: [{ id }, this.scope(user)], deletedAt: null },
      include: JOB_ORDER_READ,
    });
    if (!jo) throw new NotFoundException();
    return jo;
  }

  async history(user: AuthUser, id: string) {
    await this.get(user, id);
    return this.prisma.jobOrderStatusHistory.findMany({
      where: { jobOrderId: id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { createdBy: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async transitions(user: AuthUser, id: string) {
    return allowedTargets(await this.get(user, id), user.role);
  }

  async transition(user: AuthUser, id: string, dto: TransitionDto) {
    const jo = await this.readOrder(user, id, this.prisma);
    const fieldOutcome = jo.status === 'DISPATCHED';
    const staleAttempt = () => new ConflictException('The dispatch attempt or schedule changed meanwhile; reload and retry');
    if (dto.expectedDispatchId && !fieldOutcome) throw staleAttempt();
    const rule = findTransition(jo, dto.to, user.role);
    if (rule === 'invalid') throw new ConflictException(`Cannot move from ${jo.status} to ${dto.to}`);
    if (rule === 'forbidden') throw new ForbiddenException();

    const { to, expectedDispatchId, ...input } = dto as TransitionDto & TransitionInput;
    const missing = (rule.requires ?? []).filter((k) => input[k] === undefined || input[k] === null);
    if (missing.length) throw new BadRequestException(`Required: ${missing.join(', ')}`);
    const [attempt] = jo.dispatches;
    if (fieldOutcome && !expectedDispatchId) throw new BadRequestException('expectedDispatchId is required for a field outcome');
    if (expectedDispatchId && (jo.dispatches.length !== 1 || attempt?.id !== expectedDispatchId.toLowerCase())) {
      throw staleAttempt();
    }
    if (!fieldOutcome) await this.activePlan(jo.tenantId, input.planId);

    const now = new Date();
    const dispatch = to === 'DISPATCHED' ? await this.planDispatch(jo.tenantId, input, now) : null;
    try {
      return await this.prisma.$transaction(async (tx) => {
        let current = jo;
        if (fieldOutcome) {
          await tx.$queryRaw`SELECT id FROM job_orders WHERE id = ${id}::uuid AND tenant_id = ${jo.tenantId}::uuid FOR NO KEY UPDATE`;
          current = await this.readOrder(user, id, tx);
          const [open] = current.dispatches;
          if (current.status !== 'DISPATCHED' || current.dispatches.length !== 1 || !open || !attempt ||
              open.id !== attempt.id || open.dispatchedAt.getTime() !== attempt.dispatchedAt.getTime() ||
              open.dispatchDate.getTime() !== attempt.dispatchDate.getTime() ||
              current.dispatchedAt?.getTime() !== jo.dispatchedAt?.getTime() ||
              current.dispatchedAt?.getTime() !== open.dispatchedAt.getTime()) {
            throw staleAttempt();
          }
          await this.activePlan(current.tenantId, input.planId, tx);
        }
        const effect = rule.effect?.(current, input, user.id, now) ?? { jobOrder: {} };
        const { count } = await tx.jobOrder.updateMany({
          where: { id, status: current.status },
          data: { ...(effect.jobOrder as Prisma.JobOrderUncheckedUpdateManyInput), status: to, holdReason: null, updatedById: user.id },
        });
        if (count === 0) throw new ConflictException('The job order changed meanwhile; reload and retry');
        if (effect.customer) {
          await tx.customer.update({ where: { id: current.customerId }, data: { ...effect.customer, updatedById: user.id } });
        }
        if (dispatch) await recordDispatch(tx, jo, dispatch.at, dispatch.day, dispatch.crew, user.id);
        if (fieldOutcome && attempt) {
          const closed = await closeDispatch(tx, id, attempt.id, to, effect.jobOrder.completedAt ?? now, user.id);
          if (closed.count !== 1) throw staleAttempt();
        }
        await tx.jobOrderStatusHistory.create({
          data: {
            tenantId: jo.tenantId,
            jobOrderId: id,
            fromStatus: current.status,
            toStatus: to,
            fromHoldReason: current.holdReason,
            note: input.note,
            origin: 'NEXUS',
            createdById: user.id,
            createdAt: now,
          },
        });
        return withOpenDispatchId(await tx.jobOrder.findUniqueOrThrow({ where: { id }, include: JOB_ORDER_READ }));
      }, { isolationLevel: 'ReadCommitted' });
    } catch (e) {
      if (e instanceof TransitionError) throw new BadRequestException(e.message);
      rethrowUniqueViolation(e, 'Account number already belongs to another customer');
    }
  }

  /** Changes the crew or the day of a JO that is already DISPATCHED (e.g. dispatched for a future day). */
  async updateDispatch(user: AuthUser, id: string, input: UpdateJobOrderDispatchDto) {
    const jo = await this.get(user, id);
    if (jo.status !== 'DISPATCHED') throw new ConflictException('Only a dispatched job order has a crew to change');
    return this.prisma.$transaction(async (tx) => {
      // Take the same job-order lock as status transitions before reading the attempt's schedule.
      const [locked] = await tx.jobOrder.updateManyAndReturn({
        where: { id, tenantId: jo.tenantId, status: 'DISPATCHED', deletedAt: null },
        data: { updatedById: user.id },
        select: { dispatchedAt: true, joAt: true },
      });
      if (!locked) throw new ConflictException('The job order changed meanwhile; reload and retry');
      const open = await tx.jobOrderDispatch.findFirst({
        where: { jobOrderId: id, statusAtEnd: null },
        select: { id: true, dispatchedAt: true, dispatchDate: true, remarks: true, remarkClassifications: { select: { classificationId: true } } },
      });
      if (input.expectedDispatchId && input.expectedDispatchId !== open?.id) {
        throw new ConflictException('The dispatch attempt changed meanwhile; reload and retry');
      }
      const { timezone } = await tx.tenant.findUniqueOrThrow({ where: { id: jo.tenantId }, select: { timezone: true } });
      const now = new Date();
      const at = input.dispatchedAt ?? open?.dispatchedAt ?? locked.dispatchedAt ?? now;
      const day = open && !input.dispatchedAt ? open.dispatchDate.toISOString().slice(0, 10) : businessDay(at, timezone);
      if (at < locked.joAt) throw new BadRequestException('dispatchedAt cannot be earlier than the job order');
      const crew = await resolveCrew(tx, jo.tenantId, input, day <= businessDay(now, timezone));
      if (open) {
        if (input.remarks === undefined) crew.remarks = open.remarks;
        if (input.remarkClassificationIds === undefined) {
          crew.remarkClassificationIds = open.remarkClassifications.map(({ classificationId }) => classificationId);
        }
      }
      if (locked.dispatchedAt?.getTime() !== at.getTime()) {
        await tx.jobOrder.update({ where: { id }, data: { dispatchedAt: at } });
      }
      return recordDispatch(tx, jo, at, day, crew, user.id);
    });
  }

  /** Dispatch day in the tenant's timezone, and the validated crew (required unless the day is in the future). */
  private async planDispatch(tenantId: string, input: CrewInput & { dispatchedAt?: Date }, now: Date) {
    const { timezone } = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const at = input.dispatchedAt ?? now;
    const day = businessDay(at, timezone);
    return { at, day, crew: await resolveCrew(this.prisma, tenantId, input, day <= businessDay(now, timezone)) };
  }

  /** Puts a job order on hold inside its queue, or releases it (0002 hold_reason). */
  async hold(user: AuthUser, id: string, dto: HoldDto) {
    const jo = await this.get(user, id);
    const reason = dto.holdReason ?? null;
    if (reason === jo.holdReason) return jo;

    // FOR_COMPLIANCE is a Sales/OMD hold; the others are CX holds.
    const governing = reason ?? jo.holdReason;
    if (governing && !canManageJobOrderHold(user.role, governing)) throw new ForbiddenException();
    if (reason && !HOLD_REASON_STATUSES[reason].includes(jo.status)) {
      throw new ConflictException(`${reason} is not allowed in ${jo.status}`);
    }

    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.jobOrder.updateMany({
        where: { id, status: jo.status, holdReason: jo.holdReason },
        data: { holdReason: reason, updatedById: user.id },
      });
      if (count === 0) throw new ConflictException('The job order changed meanwhile; reload and retry');
      await tx.jobOrderStatusHistory.create({
        data: {
          tenantId: jo.tenantId,
          jobOrderId: id,
          fromStatus: jo.status,
          toStatus: jo.status,
          fromHoldReason: jo.holdReason,
          toHoldReason: reason,
          note: dto.note,
          origin: 'NEXUS',
          createdById: user.id,
        },
      });
      return tx.jobOrder.findUniqueOrThrow({ where: { id }, include: { customer: CUSTOMER_SUMMARY } });
    });
  }

  /** JOB_ORDERS read scope (0003): SALES_AGENT sees the JOs they own; TECHNICIAN the ones assigned to them. */
  private scope(user: AuthUser): Prisma.JobOrderWhereInput {
    if (permissionScope(user.role, 'JOB_ORDERS', 'R') !== 'own') return tenantWhere(user);
    if (user.role === 'SALES_AGENT') return { AND: [tenantWhere(user), { agentId: user.id }] };
    // TECHNICIAN: JOs they went out on, as leader or crew member, in any dispatch attempt.
    return { AND: [tenantWhere(user), { dispatches: { some: { OR: [{ leaderId: user.id }, { members: { some: { userId: user.id } } }] } } }] };
  }

  /** The sales owner: the caller if they are a SALES_AGENT, else an active sales user of the tenant. */
  async resolveAgent(user: AuthUser, tenantId: string, requested?: string, db: Prisma.TransactionClient = this.prisma): Promise<string | null> {
    if (user.role === 'SALES_AGENT') return user.id;
    if (!requested) return SALES_ROLES.includes(user.role) ? user.id : null;
    const agent = await db.user.findFirst({
      where: { id: requested, tenantId, role: { in: [...SALES_ROLES] }, isActive: true, deletedAt: null },
    });
    if (!agent) throw new BadRequestException('agentId must be an active sales user of the tenant');
    return agent.id;
  }

  private async activePlan(tenantId: string, planId: string | undefined, db: Prisma.TransactionClient = this.prisma) {
    if (!planId) return null;
    const plan = await db.plan.findFirst({ where: { id: planId, tenantId, isActive: true } });
    if (!plan) throw new BadRequestException('Unknown or inactive plan');
    return plan;
  }

  /** 0002: the per-role source-of-sales subset is enforced here, not only in the UI. The subset is tenant data. */
  private async checkSalesSource(user: AuthUser, tenantId: string, salesSourceId: string | undefined, db: Prisma.TransactionClient) {
    if (!salesSourceId) return;
    const source = await db.salesSource.findFirst({ where: { id: salesSourceId, tenantId, isActive: true } });
    if (!source) throw new BadRequestException('Unknown or inactive sales source');
    if (source.roles.length && !ADMINS.includes(user.role) && !source.roles.includes(user.role)) {
      throw new ForbiddenException('This sales source is not available to your role');
    }
  }

  /** Optional per-tenant window for opening close deals (legacy hardcoded 08:00–22:00). */
  private checkLeadWindow(tenant: { timezone: string; leadWindowStart: Date | null; leadWindowEnd: Date | null }) {
    if (!tenant.leadWindowStart || !tenant.leadWindowEnd) return;
    const hhmm = (d: Date) => d.toISOString().slice(11, 16);
    const now = new Intl.DateTimeFormat('en-GB', { timeZone: tenant.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
    if (now < hhmm(tenant.leadWindowStart) || now >= hhmm(tenant.leadWindowEnd)) {
      throw new BadRequestException(`Close deals can only be created between ${hhmm(tenant.leadWindowStart)} and ${hhmm(tenant.leadWindowEnd)}`);
    }
  }
}
