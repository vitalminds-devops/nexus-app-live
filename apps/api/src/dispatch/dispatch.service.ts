import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { permissionScope, type DispatchSummary } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { tenantForCreate, tenantList, tenantWhere } from '../common/tenant-scope.js';
import { Prisma } from '../generated/prisma/client.js';
import { assignedDispatch } from '../job-orders/dispatches.js';
import { businessDay } from '../job-orders/numbers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { BoardQuery, DispatchSummaryQuery, CreateCrewDto, SequenceDto, UpdateCrewDto, UpdateDispatchRowDto } from './dispatch.dto.js';

const PERSON = { select: { id: true, firstName: true, lastName: true } } as const;
const CREW_INCLUDE = { leader: PERSON, driver: PERSON, members: { include: { user: PERSON } } } as const;
const BOARD_INCLUDE = {
  jobOrder: {
    select: {
      id: true,
      joNumber: true,
      type: true,
      status: true,
      installationSchedule: true,
      serviceProvince: true,
      serviceCity: true,
      serviceBarangay: true,
      serviceStreet: true,
      customer: { select: { id: true, firstName: true, lastName: true, mobileNumber: true, accountNumber: true } },
    },
  },
  crew: { select: { id: true, name: true } },
  leader: PERSON,
  driver: PERSON,
  members: { include: { user: PERSON } },
} as const;
const BOARD_ORDER: Prisma.JobOrderDispatchOrderByWithRelationInput[] = [
  { municipalityGroup: { sort: 'asc', nulls: 'last' } },
  { sequence: { sort: 'asc', nulls: 'last' } },
  { dispatchedAt: 'asc' },
];

@Injectable()
export class DispatchService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Crews with `dispatchesToday` (their dispatch rows for today's business day in their own tenant's timezone) and
   * `dispatchesOpenToday` (the ones not yet ended: still out).
   */
  async listCrews(user: AuthUser, includeInactive = false) {
    const crews = await this.prisma.crew.findMany({
      where: { AND: [this.crewScope(user)], isActive: includeInactive ? undefined : true },
      include: CREW_INCLUDE,
      orderBy: { name: 'asc' },
    });
    // One grouped count per tenant: a platform administrator sees crews of several timezones.
    const tenants = await this.prisma.tenant.findMany({ where: { id: { in: [...new Set(crews.map((c) => c.tenantId))] } }, select: { id: true, timezone: true } });
    const total = new Map<string, number>();
    const open = new Map<string, number>();
    await Promise.all(tenants.map(async ({ id: tenantId, timezone }) => {
      const where = { tenantId, crewId: { in: crews.filter((c) => c.tenantId === tenantId).map((c) => c.id) }, dispatchDate: new Date(businessDay(new Date(), timezone)) };
      const count = async (extra: Prisma.JobOrderDispatchWhereInput, into: Map<string, number>) => {
        for (const g of await this.prisma.jobOrderDispatch.groupBy({ by: ['crewId'], where: { ...where, ...extra }, _count: { _all: true } })) {
          if (g.crewId) into.set(g.crewId, g._count._all);
        }
      };
      await Promise.all([count({}, total), count({ endedAt: null }, open)]);
    }));
    return crews.map((c) => ({ ...c, dispatchesToday: total.get(c.id) ?? 0, dispatchesOpenToday: open.get(c.id) ?? 0 }));
  }

  /** The day board's strip: dispatch rows of one business day, and active crews, in the caller's read scope. */
  async summary(user: AuthUser, q: DispatchSummaryQuery): Promise<DispatchSummary> {
    const picked = user.tenantId ?? q.tenantId;
    const timezone = picked ? (await this.prisma.tenant.findUniqueOrThrow({ where: { id: picked } })).timezone : 'Asia/Manila';
    const date = q.date ?? businessDay(new Date(), timezone);
    const where = { AND: [this.dispatchScope(user), tenantList(user, q.tenantId)], dispatchDate: new Date(date) };
    const [dispatches, stillOut, activeCrews] = await Promise.all([
      this.prisma.jobOrderDispatch.count({ where }),
      this.prisma.jobOrderDispatch.count({ where: { ...where, endedAt: null } }),
      this.prisma.crew.count({ where: { AND: [this.crewScope(user), tenantList(user, q.tenantId)], isActive: true } }),
    ]);
    return { date, dispatches, stillOut, finished: dispatches - stillOut, activeCrews };
  }

  async createCrew(user: AuthUser, dto: CreateCrewDto) {
    const { tenantId: requested, memberIds = [], ...fields } = dto;
    const tenantId = tenantForCreate(user, requested);
    await this.checkTechnicians(tenantId, [fields.leaderId, fields.driverId, ...memberIds]);
    await this.checkLocation(tenantId, fields.stockLocationId);
    try {
      return await this.prisma.crew.create({
        data: {
          ...fields,
          tenantId,
          createdById: user.id,
          updatedById: user.id,
          members: { create: memberIds.map((userId) => ({ userId })) },
        },
        include: CREW_INCLUDE,
      });
    } catch (e) {
      rethrowUniqueViolation(e, 'The crew name is already in use');
    }
  }

  async updateCrew(user: AuthUser, id: string, dto: UpdateCrewDto) {
    const crew = await this.prisma.crew.findFirst({ where: { AND: [{ id }, tenantWhere(user)] } });
    if (!crew) throw new NotFoundException();
    const { memberIds, ...fields } = dto;
    await this.checkTechnicians(crew.tenantId, [fields.leaderId, fields.driverId, ...(memberIds ?? [])]);
    await this.checkLocation(crew.tenantId, fields.stockLocationId);
    try {
      return await this.prisma.crew.update({
        where: { id },
        data: {
          ...fields,
          updatedById: user.id,
          // Current membership only; history lives in the dispatch snapshots.
          ...(memberIds ? { members: { deleteMany: {}, create: memberIds.map((userId) => ({ userId })) } } : {}),
        },
        include: CREW_INCLUDE,
      });
    } catch (e) {
      rethrowUniqueViolation(e, 'The crew name is already in use');
    }
  }

  /** Monitoring board for one business day (I-F10): every dispatch row of that day, in board order. */
  board(user: AuthUser, q: BoardQuery) {
    return this.prisma.jobOrderDispatch.findMany({
      where: { AND: [this.dispatchScope(user)], dispatchDate: new Date(q.date) },
      include: BOARD_INCLUDE,
      orderBy: BOARD_ORDER,
    });
  }

  /** Technician portal (I-F16): today's dispatches, in the tenant's timezone, where the caller is leader or member. */
  async today(user: AuthUser) {
    if (!user.tenantId) return [];
    const { timezone } = await this.prisma.tenant.findUniqueOrThrow({ where: { id: user.tenantId } });
    return this.prisma.jobOrderDispatch.findMany({
      where: { AND: [tenantWhere(user), assignedDispatch(user.id)], dispatchDate: new Date(businessDay(new Date(), timezone)) },
      include: BOARD_INCLUDE,
      orderBy: BOARD_ORDER,
    });
  }

  /** Sets the day's order. Every id must be a dispatch row of that day in the caller's tenant. */
  async setSequence(user: AuthUser, dto: SequenceDto) {
    const dispatchDate = new Date(dto.date);
    const ids = dto.dispatchIds.map((id) => id.toLowerCase());
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Every id must be a dispatch of that day');
    // Board position follows the request. Lock order follows the canonical UUID.
    const rows = ids.map((id, i) => ({ id, sequence: i + 1 })).sort((a, b) => a.id.localeCompare(b.id));
    try {
      await this.prisma.$transaction(rows.map(({ id, sequence }) =>
        this.prisma.jobOrderDispatch.update({
          where: { AND: [tenantWhere(user)], id, dispatchDate },
          data: { sequence, updatedById: user.id },
        }),
      ));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new BadRequestException('Every id must be a dispatch of that day');
      }
      throw error;
    }
    return this.board(user, { date: dto.date });
  }

  async updateRow(user: AuthUser, id: string, dto: UpdateDispatchRowDto) {
    const row = await this.prisma.jobOrderDispatch.findFirst({ where: { AND: [{ id }, tenantWhere(user)] } });
    if (!row) throw new NotFoundException();
    return this.prisma.jobOrderDispatch.update({ where: { id }, data: { ...dto, updatedById: user.id }, include: BOARD_INCLUDE });
  }

  /** DISPATCH read scope (0003): TECHNICIAN sees only the rows they are on. */
  private dispatchScope(user: AuthUser): Prisma.JobOrderDispatchWhereInput {
    const own = permissionScope(user.role, 'DISPATCH', 'R') === 'own';
    return own ? { AND: [tenantWhere(user), assignedDispatch(user.id)] } : tenantWhere(user);
  }

  private crewScope(user: AuthUser): Prisma.CrewWhereInput {
    const own = permissionScope(user.role, 'DISPATCH', 'R') === 'own';
    return own ? { AND: [tenantWhere(user), { OR: [{ leaderId: user.id }, { members: { some: { userId: user.id } } }] }] } : tenantWhere(user);
  }

  private async checkLocation(tenantId: string, id: string | null | undefined) {
    if (id && !(await this.prisma.stockLocation.findFirst({ where: { id, tenantId, isActive: true } }))) {
      throw new BadRequestException('Unknown or inactive stock location');
    }
  }

  private async checkTechnicians(tenantId: string, ids: (string | null | undefined)[]) {
    const people = [...new Set(ids.filter((id): id is string => !!id))];
    if (!people.length) return;
    const count = await this.prisma.user.count({ where: { id: { in: people }, tenantId, role: 'TECHNICIAN', isActive: true, deletedAt: null } });
    if (count !== people.length) throw new BadRequestException('Leader, driver and members must be active technicians of the tenant');
  }
}
