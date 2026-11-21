import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { permissionScope } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { tenantForCreate, tenantWhere } from '../common/tenant-scope.js';
import type { Prisma } from '../generated/prisma/client.js';
import { businessDay } from '../job-orders/numbers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { BoardQuery, CreateCrewDto, SequenceDto, UpdateCrewDto, UpdateDispatchRowDto } from './dispatch.dto.js';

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

  listCrews(user: AuthUser, includeInactive = false) {
    return this.prisma.crew.findMany({
      where: { AND: [this.crewScope(user)], isActive: includeInactive ? undefined : true },
      include: CREW_INCLUDE,
      orderBy: { name: 'asc' },
    });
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
      where: { AND: [tenantWhere(user), this.crewOf(user)], dispatchDate: new Date(businessDay(new Date(), timezone)) },
      include: BOARD_INCLUDE,
      orderBy: BOARD_ORDER,
    });
  }

  /** Sets the day's order. Every id must be a dispatch row of that day in the caller's tenant. */
  async setSequence(user: AuthUser, dto: SequenceDto) {
    const rows = await this.prisma.jobOrderDispatch.findMany({
      where: { AND: [tenantWhere(user)], id: { in: dto.dispatchIds }, dispatchDate: new Date(dto.date) },
      select: { id: true },
    });
    if (rows.length !== dto.dispatchIds.length) throw new BadRequestException('Every id must be a dispatch of that day');
    await this.prisma.$transaction(
      dto.dispatchIds.map((id, i) => this.prisma.jobOrderDispatch.update({ where: { id }, data: { sequence: i + 1, updatedById: user.id } })),
    );
    return this.board(user, { date: dto.date });
  }

  async updateRow(user: AuthUser, id: string, dto: UpdateDispatchRowDto) {
    const row = await this.prisma.jobOrderDispatch.findFirst({ where: { AND: [{ id }, tenantWhere(user)] } });
    if (!row) throw new NotFoundException();
    return this.prisma.jobOrderDispatch.update({ where: { id }, data: { ...dto, updatedById: user.id }, include: BOARD_INCLUDE });
  }

  private crewOf(user: AuthUser): Prisma.JobOrderDispatchWhereInput {
    return { OR: [{ leaderId: user.id }, { members: { some: { userId: user.id } } }] };
  }

  /** DISPATCH read scope (0003): TECHNICIAN sees only the rows they are on. */
  private dispatchScope(user: AuthUser): Prisma.JobOrderDispatchWhereInput {
    const own = permissionScope(user.role, 'DISPATCH', 'R') === 'own';
    return own ? { AND: [tenantWhere(user), this.crewOf(user)] } : tenantWhere(user);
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
