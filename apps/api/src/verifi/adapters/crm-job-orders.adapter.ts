import { Injectable } from '@nestjs/common';
import { joinAddress, sarReadyStatuses, verifiJobTypes } from '@nexus/verifi-shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { assignedDispatch } from '../../job-orders/dispatches.js';
import { businessDay } from '../../job-orders/numbers.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { VerifiUser } from '../ports/current-user.port.js';
import { DISPATCH_PAGE_SIZE, type DispatchPage, type JobOrderDetails, type JobOrdersPort } from '../ports/job-orders.port.js';

const person = (u: { firstName: string; lastName: string } | null) => (u ? `${u.firstName} ${u.lastName}`.trim() : null);

const FACTS = { napCode: true, actualNapCode: true, napPortNumber: true, modemSerialNumber: true, plan: { select: { downloadMbps: true } } } as const;
// What a photo is checked against: the installed NAP wins over the planned one, as in Inventory (actual_nap_code || nap_code).
const facts = (jo: { napCode: string | null; actualNapCode: string | null; napPortNumber: number | null; modemSerialNumber: string | null; plan: { downloadMbps: number | null } | null }) => ({
  napCode: jo.actualNapCode || jo.napCode || '',
  portNumber: jo.napPortNumber === null ? '' : String(jo.napPortNumber),
  modemSerial: (jo.modemSerialNumber ?? '').trim(),
  planMbps: jo.plan?.downloadMbps ?? 0,
});

@Injectable()
export class CrmJobOrdersAdapter implements JobOrdersPort {
  constructor(private readonly prisma: PrismaService) {}

  find(user: VerifiUser, jobOrderId: string) {
    return this.prisma.jobOrder.findFirst({
      where: { id: jobOrderId, deletedAt: null, ...(user.tenantId ? { tenantId: user.tenantId } : {}) },
      select: { id: true, tenantId: true, type: true },
    });
  }

  async details(user: VerifiUser, jobOrderId: string): Promise<JobOrderDetails | null> {
    const jo = await this.prisma.jobOrder.findFirst({
      where: { id: jobOrderId, deletedAt: null, ...(user.tenantId ? { tenantId: user.tenantId } : {}) },
      select: {
        joNumber: true,
        type: true,
        status: true,
        serviceStreet: true,
        serviceBarangay: true,
        serviceCity: true,
        serviceProvince: true,
        napCode: true,
        actualNapCode: true,
        napPortNumber: true,
        modemSerialNumber: true,
        bundleBoxSerialNumber: true,
        dispatchRemarks: true,
        customer: { select: { firstName: true, lastName: true } },
        plan: { select: { name: true, downloadMbps: true } },
        sar: { select: { id: true, number: true } },
        dispatches: {
          orderBy: [{ dispatchedAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: {
            leader: { select: { firstName: true, lastName: true } },
            members: { select: { user: { select: { firstName: true, lastName: true } } }, orderBy: { user: { firstName: 'asc' } } },
          },
        },
      },
    });
    if (!jo) return null;
    const [dispatch] = jo.dispatches;
    return {
      joNumber: jo.joNumber,
      type: jo.type,
      status: jo.status,
      customerName: person(jo.customer) ?? '',
      address: joinAddress([jo.serviceStreet, jo.serviceBarangay, jo.serviceCity, jo.serviceProvince]),
      plan: jo.plan?.name ?? null,
      planMbps: jo.plan?.downloadMbps ?? 0,
      // The installed NAP wins over the planned one, as in Inventory (actual_nap_code || nap_code).
      napCode: jo.actualNapCode || jo.napCode || null,
      portNumber: jo.napPortNumber,
      modemSerial: jo.modemSerialNumber,
      bundleBoxSerial: jo.bundleBoxSerialNumber,
      remarks: jo.dispatchRemarks,
      leader: person(dispatch?.leader ?? null),
      members: dispatch?.members.map((m) => person(m.user)!) ?? [],
      sar: jo.sar,
    };
  }

  /**
   * Section 6.2 mapped onto Nexus (0013 § 10): an open dispatch (still DISPATCHED) or one that ended FOC_INSTALLED,
   * ACTIVATED or RESOLVED, of an ACTIVATION or REPAIR job order, in the dispatch board's order.
   */
  async listDispatches(user: VerifiUser, technicianId: string | null, date: string | undefined, page: number): Promise<DispatchPage> {
    const day = date ?? businessDay(new Date(), await this.timezone(user));
    const where: Prisma.JobOrderDispatchWhereInput = {
      AND: [
        user.tenantId ? { tenantId: user.tenantId } : {},
        technicianId ? assignedDispatch(technicianId) : {},
        { OR: [{ statusAtEnd: null }, { statusAtEnd: { in: [...sarReadyStatuses] } }] },
      ],
      dispatchDate: new Date(day),
      jobOrder: { type: { in: [...verifiJobTypes] }, deletedAt: null },
    };
    const [total, rows] = await Promise.all([
      this.prisma.jobOrderDispatch.count({ where }),
      this.prisma.jobOrderDispatch.findMany({
        where,
        orderBy: [
          { municipalityGroup: { sort: 'asc', nulls: 'last' } },
          { sequence: { sort: 'asc', nulls: 'last' } },
          { dispatchedAt: 'asc' },
          { id: 'asc' },
        ],
        skip: (page - 1) * DISPATCH_PAGE_SIZE,
        take: DISPATCH_PAGE_SIZE,
        select: {
          id: true,
          dispatchDate: true,
          sequence: true,
          statusAtEnd: true,
          leader: { select: { firstName: true, lastName: true } },
          members: { select: { user: { select: { firstName: true, lastName: true } } }, orderBy: { user: { firstName: 'asc' } } },
          jobOrder: {
            select: {
              id: true,
              joNumber: true,
              type: true,
              status: true,
              serviceStreet: true,
              serviceBarangay: true,
              serviceCity: true,
              serviceProvince: true,
              customer: { select: { firstName: true, lastName: true } },
              verifiJob: { select: { id: true, status: true } },
              sar: { select: { id: true, number: true } },
            },
          },
        },
      }),
    ]);
    return {
      date: day,
      page,
      pageSize: DISPATCH_PAGE_SIZE,
      total,
      rows: rows.map((d) => ({
        dispatchId: d.id,
        dispatchDate: d.dispatchDate.toISOString().slice(0, 10),
        sequence: d.sequence,
        dispatchStatus: d.statusAtEnd ?? 'DISPATCHED',
        jobOrder: {
          id: d.jobOrder.id,
          joNumber: d.jobOrder.joNumber,
          type: d.jobOrder.type,
          status: d.jobOrder.status,
          customerName: person(d.jobOrder.customer) ?? '',
          address: joinAddress([d.jobOrder.serviceStreet, d.jobOrder.serviceBarangay, d.jobOrder.serviceCity, d.jobOrder.serviceProvince]),
        },
        leader: person(d.leader),
        members: d.members.map((m) => person(m.user)!),
        verifiJob: d.jobOrder.verifiJob,
        sar: d.jobOrder.sar,
      })),
    };
  }

  async dispatchStatus(user: VerifiUser, jobOrderId: string) {
    const jo = await this.prisma.jobOrder.findFirst({
      where: { id: jobOrderId, deletedAt: null, ...(user.tenantId ? { tenantId: user.tenantId } : {}) },
      select: {
        type: true,
        status: true,
        completedAt: true,
        dispatchRemarks: true,
        dispatches: {
          orderBy: [{ dispatchedAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { dispatchDate: true, statusAtEnd: true, endedAt: true, remarks: true },
        },
      },
    });
    if (!jo) return null;
    const [d] = jo.dispatches;
    return {
      type: jo.type,
      status: jo.status,
      completedAt: jo.completedAt,
      remarks: jo.dispatchRemarks,
      latestDispatch: d ? { dispatchDate: d.dispatchDate.toISOString().slice(0, 10), statusAtEnd: d.statusAtEnd, endedAt: d.endedAt, remarks: d.remarks } : null,
    };
  }

  async verificationFacts(tenantId: string, jobOrderId: string) {
    const jo = await this.prisma.jobOrder.findFirst({ where: { id: jobOrderId, tenantId }, select: FACTS });
    return jo && facts(jo);
  }

  async verificationFactsMany(jobOrderIds: string[]) {
    const rows = await this.prisma.jobOrder.findMany({ where: { id: { in: jobOrderIds } }, select: { id: true, ...FACTS } });
    return new Map(rows.map((jo) => [jo.id, facts(jo)]));
  }

  // Same rule as Nexus's own field access (assignedDispatch), over every dispatch of the job order.
  async isAssigned(jobOrderId: string, technicianId: string) {
    const dispatch = await this.prisma.jobOrderDispatch.findFirst({
      where: { jobOrderId, ...assignedDispatch(technicianId) },
      select: { id: true },
    });
    return !!dispatch;
  }

  // shortcut: a Super Administrator has no tenant, so their default day is UTC's; they can pass ?date.
  private async timezone(user: VerifiUser) {
    if (!user.tenantId) return 'UTC';
    return (await this.prisma.tenant.findUniqueOrThrow({ where: { id: user.tenantId }, select: { timezone: true } })).timezone;
  }
}
