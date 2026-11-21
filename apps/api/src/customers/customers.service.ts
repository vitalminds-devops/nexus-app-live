import { Injectable, NotFoundException } from '@nestjs/common';
import { permissionScope } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { tenantForCreate, tenantWhere } from '../common/tenant-scope.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateCustomerDto, ListCustomersQuery, UpdateCustomerDto } from './customers.dto.js';

const toDate = (v: string | null | undefined) => (v == null ? v : new Date(v));

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthUser, dto: CreateCustomerDto) {
    const { tenantId: requested, ...fields } = dto;
    try {
      return await this.prisma.customer.create({
        data: {
          ...fields,
          status: fields.status ?? 'PROSPECT',
          birthday: toDate(fields.birthday),
          tenantId: tenantForCreate(user, requested),
          createdById: user.id,
          updatedById: user.id,
        },
      });
    } catch (e) {
      rethrowUniqueViolation(e, 'Account number already in use');
    }
  }

  list(user: AuthUser, query: ListCustomersQuery) {
    const q = query.q?.trim();
    return this.prisma.customer.findMany({
      where: {
        AND: [
          this.scope(user),
          q
            ? {
                OR: [
                  { lastName: { contains: q, mode: 'insensitive' } },
                  { firstName: { contains: q, mode: 'insensitive' } },
                  { accountNumber: q },
                ],
              }
            : {},
        ],
        status: query.status,
        deletedAt: null,
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      // shortcut: first 100 only; add keyset pagination when the customer screen needs it.
      take: 100,
    });
  }

  async get(user: AuthUser, id: string) {
    const customer = await this.prisma.customer.findFirst({ where: { AND: [{ id }, this.scope(user)], deletedAt: null } });
    if (!customer) throw new NotFoundException();
    return customer;
  }

  async update(user: AuthUser, id: string, dto: UpdateCustomerDto) {
    await this.get(user, id);
    try {
      return await this.prisma.customer.update({
        where: { id },
        data: { ...dto, birthday: toDate(dto.birthday), updatedById: user.id },
      });
    } catch (e) {
      rethrowUniqueViolation(e, 'Account number already in use');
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
