import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { identityKey, normalizeBirthday, normalizeMobile, permissionScope, type CustomersSummary, type DuplicateMatch } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { monthBounds } from '../common/period.js';
import type { TenantQuery } from '../common/tenant-query.js';
import { tenantForCreate, tenantList, tenantWhere } from '../common/tenant-scope.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LocationsService, type AddressCodes } from '../locations/locations.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateCustomerDto, DuplicateCheckDto, ListCustomersQuery, UpdateCustomerDto } from './customers.dto.js';

const toDate = (v: string | null | undefined) => (v == null ? v : new Date(v));
const ASSIGNEE = { assignedTo: { select: { id: true, firstName: true, lastName: true } } } as const;

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: LocationsService,
  ) {}

  async create(user: AuthUser, dto: CreateCustomerDto, db: Prisma.TransactionClient = this.prisma) {
    const { tenantId: requested, ...fields } = dto;
    const tenantId = tenantForCreate(user, requested);
    await this.checkAssignee(tenantId, fields.assignedToId, db);
    const address = await this.address(tenantId, fields, db);
    try {
      return await db.customer.create({
        data: {
          ...fields,
          ...address,
          status: fields.status ?? 'PROSPECT',
          birthday: toDate(fields.birthday),
          tenantId,
          createdById: user.id,
          updatedById: user.id,
        },
        include: ASSIGNEE,
      });
    } catch (e) {
      rethrowUniqueViolation(e, 'Account number already in use');
    }
  }

  async summary(user: AuthUser, q: TenantQuery): Promise<CustomersSummary> {
    const month = await monthBounds(this.prisma, user.tenantId ?? q.tenantId);
    const where = { AND: [this.scope(user), tenantList(user, q.tenantId)], deletedAt: null };
    const [total, active, prospects, newThisMonth] = await Promise.all([
      this.prisma.customer.count({ where }),
      this.prisma.customer.count({ where: { ...where, status: 'ACTIVE' } }),
      this.prisma.customer.count({ where: { ...where, status: 'PROSPECT' } }),
      this.prisma.customer.count({ where: { ...where, createdAt: { gte: month.start, lt: month.end } } }),
    ]);
    return { total, active, prospects, newThisMonth };
  }

  list(user: AuthUser, query: ListCustomersQuery) {
    const q = query.q?.trim();
    return this.prisma.customer.findMany({
      where: {
        AND: [
          this.scope(user),
          user.role === 'SUPER_ADMIN' && query.tenantId ? { tenantId: query.tenantId } : {},
          q
            ? {
                OR: [
                  { lastName: { contains: q, mode: 'insensitive' } },
                  { firstName: { contains: q, mode: 'insensitive' } },
                  { accountNumber: q },
                  { mobileNumber: { contains: q } },
                  { email: q },
                ],
              }
            : {},
          query.after ? { id: { lt: query.after } } : {},
        ],
        status: query.status,
        deletedAt: null,
      },
      include: ASSIGNEE,
      // Newest first, paged by id (UUID v7 is time-ordered), like the other lists (WEB-UI § 5).
      orderBy: { id: 'desc' },
      take: Math.min(query.limit ?? 50, 200),
    });
  }

  /**
   * Customers that are probably the same person (0007): equal normalized name, birthday and mobile.
   * Tenant-wide on purpose, so a SALES_AGENT also sees matches others created; hence only the limited fields.
   */
  async duplicateCheck(user: AuthUser, dto: DuplicateCheckDto): Promise<DuplicateMatch[]> {
    const tenantId = tenantForCreate(user, dto.tenantId);
    const key = identityKey(dto);
    if (!key) return [];
    // shortcut: no index on birthday, one tenant's customers are scanned; add (tenant_id, birthday) if a tenant outgrows it.
    const rows = await this.prisma.customer.findMany({
      where: { tenantId, deletedAt: null, birthday: new Date(normalizeBirthday(dto.birthday)!), id: dto.excludeId && { not: dto.excludeId } },
      select: { id: true, firstName: true, lastName: true, birthday: true, mobileNumber: true, accountNumber: true, status: true },
      orderBy: { id: 'desc' },
    });
    return rows
      .filter((c) => identityKey(c) === key)
      .slice(0, 5)
      .map((c) => ({
        id: c.id,
        name: `${c.firstName} ${c.lastName}`,
        accountNumber: c.accountNumber,
        status: c.status,
        mobileLast4: normalizeMobile(c.mobileNumber)!.slice(-4),
      }));
  }

  async get(user: AuthUser, id: string) {
    const customer = await this.prisma.customer.findFirst({ where: { AND: [{ id }, this.scope(user)], deletedAt: null }, include: ASSIGNEE });
    if (!customer) throw new NotFoundException();
    return customer;
  }

  async update(user: AuthUser, id: string, dto: UpdateCustomerDto) {
    const customer = await this.get(user, id);
    await this.checkAssignee(customer.tenantId, dto.assignedToId);
    const address = await this.address(customer.tenantId, dto);
    try {
      return await this.prisma.customer.update({
        where: { id },
        data: { ...dto, ...address, birthday: toDate(dto.birthday), updatedById: user.id },
        include: ASSIGNEE,
      });
    } catch (e) {
      rethrowUniqueViolation(e, 'Account number already in use');
    }
  }

  /** Any PSGC code sent replaces the whole province/city/barangay; none sent leaves it as stored. */
  private async address(tenantId: string, { provinceCode, cityCode, barangayCode }: AddressCodes, db: Prisma.TransactionClient = this.prisma) {
    if (provinceCode === undefined && cityCode === undefined && barangayCode === undefined) return {};
    return this.locations.resolve(tenantId, { provinceCode, cityCode, barangayCode }, db);
  }

  private async checkAssignee(tenantId: string, id: string | null | undefined, db: Prisma.TransactionClient = this.prisma) {
    if (id && !(await db.user.findFirst({ where: { id, tenantId, isActive: true, deletedAt: null } }))) {
      throw new BadRequestException('Unknown user for assignedToId');
    }
  }

  // shortcut: customers have no module in the 0003 matrix yet, so they follow JOB_ORDERS;
  // "own" = customers the caller created. Revisit with the Phase 2 sales module.
  private scope(user: AuthUser): Prisma.CustomerWhereInput {
    return permissionScope(user.role, 'JOB_ORDERS', 'R') === 'own'
      ? { AND: [tenantWhere(user), { createdById: user.id }] }
      : tenantWhere(user);
  }
}
