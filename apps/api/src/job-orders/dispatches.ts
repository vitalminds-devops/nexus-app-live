import { BadRequestException } from '@nestjs/common';
import type { JobOrderStatus, Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/** Who goes out on a dispatch. Leader, driver and members default to the crew's own. */
export interface CrewInput {
  crewId?: string;
  leaderId?: string;
  // null = no driver for this dispatch; undefined = the crew's driver.
  driverId?: string | null;
  memberIds?: string[];
  remarkClassificationIds?: string[];
  remarks?: string | null;
}

export interface ResolvedCrew {
  crewId: string | null;
  leaderId: string | null;
  driverId: string | null;
  memberIds: string[];
  remarkClassificationIds: string[];
  remarks: string | null;
}

/** A driver only has field access when also recorded as the leader or a member. */
export function assignedDispatch(userId: string): Prisma.JobOrderDispatchWhereInput {
  return { OR: [{ leaderId: userId }, { members: { some: { userId } } }] };
}

/**
 * Validates the crew against the tenant: active crew, active TECHNICIAN users, active classifications.
 * `required` (dispatch day is today or earlier, 0002 / Inventory W6): crew, leader and at least one member.
 */
export async function resolveCrew(prisma: PrismaService, tenantId: string, input: CrewInput, required: boolean): Promise<ResolvedCrew> {
  let crew = null;
  if (input.crewId) {
    crew = await prisma.crew.findFirst({ where: { id: input.crewId, tenantId, isActive: true }, include: { members: true } });
    if (!crew) throw new BadRequestException('Unknown or inactive crew');
  }
  const resolved: ResolvedCrew = {
    crewId: crew?.id ?? null,
    leaderId: input.leaderId ?? crew?.leaderId ?? null,
    driverId: input.driverId !== undefined ? input.driverId : (crew?.driverId ?? null),
    memberIds: [...new Set(input.memberIds ?? crew?.members.map((m) => m.userId) ?? [])],
    remarkClassificationIds: [...new Set(input.remarkClassificationIds ?? [])],
    remarks: input.remarks ?? null,
  };
  if (required && (!resolved.crewId || !resolved.leaderId || !resolved.memberIds.length)) {
    throw new BadRequestException('A crew with a leader and members is required for a dispatch date of today or earlier');
  }

  const people = [...new Set([resolved.leaderId, resolved.driverId, ...resolved.memberIds].filter((id): id is string => !!id))];
  const technicians = await prisma.user.count({ where: { id: { in: people }, tenantId, role: 'TECHNICIAN', isActive: true, deletedAt: null } });
  // Inventory kept only active technicians silently; Nexus rejects instead of dropping people.
  if (technicians !== people.length) throw new BadRequestException('Leader, driver and members must be active technicians of the tenant');

  const ids = resolved.remarkClassificationIds;
  if (ids.length && (await prisma.remarkClassification.count({ where: { id: { in: ids }, tenantId, isActive: true } })) !== ids.length) {
    throw new BadRequestException('Unknown remarks classification');
  }
  return resolved;
}

/**
 * Writes the crew snapshot for the job order's current attempt. The open row (no result yet) is updated in place,
 * so changing a future dispatch day or crew never deletes history; a new attempt after a field result adds a row.
 */
export async function recordDispatch(
  tx: Prisma.TransactionClient,
  jo: { id: string; tenantId: string },
  dispatchedAt: Date,
  dispatchDate: string,
  crew: ResolvedCrew,
  actorId: string,
) {
  const { memberIds, remarkClassificationIds, ...fields } = crew;
  const data = { ...fields, dispatchedAt, dispatchDate: new Date(dispatchDate), updatedById: actorId };
  const open = await tx.jobOrderDispatch.findFirst({ where: { jobOrderId: jo.id, statusAtEnd: null } });
  const dispatch = open
    ? await tx.jobOrderDispatch.update({ where: { id: open.id }, data })
    : await tx.jobOrderDispatch.create({ data: { ...data, tenantId: jo.tenantId, jobOrderId: jo.id, createdById: actorId } });
  if (open) {
    await tx.jobOrderDispatchMember.deleteMany({ where: { dispatchId: dispatch.id } });
    await tx.jobOrderDispatchRemark.deleteMany({ where: { dispatchId: dispatch.id } });
  }
  await tx.jobOrderDispatchMember.createMany({ data: memberIds.map((userId) => ({ dispatchId: dispatch.id, userId })) });
  await tx.jobOrderDispatchRemark.createMany({
    data: remarkClassificationIds.map((classificationId) => ({ dispatchId: dispatch.id, classificationId })),
  });
  return dispatch;
}

/** Closes the current attempt with its field result. */
export function closeDispatch(tx: Prisma.TransactionClient, jobOrderId: string, status: JobOrderStatus, endedAt: Date, actorId: string) {
  return tx.jobOrderDispatch.updateMany({
    where: { jobOrderId, statusAtEnd: null },
    data: { statusAtEnd: status, endedAt, updatedById: actorId },
  });
}
