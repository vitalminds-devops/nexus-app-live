import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { SarRecordsPort } from '../ports/sar-records.port.js';

@Injectable()
export class CrmSarRecordsAdapter implements SarRecordsPort {
  constructor(private readonly prisma: PrismaService) {}

  async find(tenantId: string | null, jobOrderId: string) {
    const sar = await this.prisma.serviceAcceptanceReport.findFirst({
      where: { jobOrderId, ...(tenantId ? { tenantId } : {}) },
      select: {
        id: true,
        number: true,
        revisions: {
          orderBy: { revision: 'desc' },
          take: 1,
          select: { revision: true, submittedAt: true, engineerSignature: { select: { deletedAt: true } }, customerSignature: { select: { deletedAt: true } } },
        },
      },
    });
    const [latest] = sar?.revisions ?? [];
    if (!sar || !latest) return null;
    return {
      id: sar.id,
      number: sar.number,
      revision: latest.revision,
      submittedAt: latest.submittedAt,
      signedBy: { engineer: !latest.engineerSignature.deletedAt, customer: !latest.customerSignature.deletedAt },
    };
  }
}
