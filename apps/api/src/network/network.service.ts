import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Role } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { tenantForCreate, tenantWhere } from '../common/tenant-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateOutageDto, ListOutagesQuery, UpdateOutageDto } from './network.dto.js';

/** 0003: the NETWORK rights of Sales Support and Dispatch do not cover outages. */
const OUTAGE_WRITERS: readonly Role[] = ['SUPER_ADMIN', 'ADMIN', 'BC_OFFICER'];

@Injectable()
export class NetworkService {
  constructor(private readonly prisma: PrismaService) {}

  listOutages(user: AuthUser, q: ListOutagesQuery) {
    return this.prisma.outage.findMany({
      where: {
        AND: [tenantWhere(user), q.after ? { id: { lt: q.after } } : {}],
        resolvedAt: q.open === undefined ? undefined : q.open ? null : { not: null },
      },
      orderBy: { id: 'desc' },
      take: Math.min(q.limit ?? 50, 200),
    });
  }

  async createOutage(user: AuthUser, dto: CreateOutageDto) {
    if (!OUTAGE_WRITERS.includes(user.role)) throw new ForbiddenException();
    const { tenantId: requested, ...fields } = dto;
    this.checkTimes(fields);
    return this.prisma.outage.create({ data: { ...fields, tenantId: tenantForCreate(user, requested), createdById: user.id, updatedById: user.id } });
  }

  async updateOutage(user: AuthUser, id: string, dto: UpdateOutageDto) {
    if (!OUTAGE_WRITERS.includes(user.role)) throw new ForbiddenException();
    const outage = await this.prisma.outage.findFirst({ where: { AND: [{ id }, tenantWhere(user)] } });
    if (!outage) throw new NotFoundException();
    this.checkTimes({
      startedAt: dto.startedAt ?? outage.startedAt,
      resolvedAt: dto.resolvedAt === undefined ? outage.resolvedAt : dto.resolvedAt,
    });
    return this.prisma.outage.update({ where: { id }, data: { ...dto, updatedById: user.id } });
  }

  private checkTimes(f: { startedAt: Date; resolvedAt?: Date | null }) {
    if (f.resolvedAt && f.resolvedAt < f.startedAt) throw new BadRequestException('resolvedAt cannot be earlier than startedAt');
  }
}
