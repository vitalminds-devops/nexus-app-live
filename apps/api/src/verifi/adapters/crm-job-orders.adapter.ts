import { Injectable } from '@nestjs/common';
import { assignedDispatch } from '../../job-orders/dispatches.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { JobOrdersPort } from '../ports/job-orders.port.js';

@Injectable()
export class CrmJobOrdersAdapter implements JobOrdersPort {
  constructor(private readonly prisma: PrismaService) {}

  // Same rule as Nexus's own field access (assignedDispatch), over every dispatch of the job order.
  async isAssigned(jobOrderId: string, technicianId: string) {
    const dispatch = await this.prisma.jobOrderDispatch.findFirst({
      where: { jobOrderId, ...assignedDispatch(technicianId) },
      select: { id: true },
    });
    return !!dispatch;
  }
}
