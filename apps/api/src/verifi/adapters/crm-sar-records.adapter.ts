import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { SarRecord, SarRecordsPort } from '../ports/sar-records.port.js';
import type { VerifiTx } from '../shared/verifi-tx.js';

// The SAR with its latest revision and whether that revision's signature files are still on record.
const SELECT = {
  id: true,
  number: true,
  jobOrderId: true,
  revisions: {
    orderBy: { revision: 'desc' },
    take: 1,
    select: {
      revision: true,
      submittedAt: true,
      engineerSignatureFileId: true,
      customerSignatureFileId: true,
      engineerSignature: { select: { deletedAt: true } },
      customerSignature: { select: { deletedAt: true } },
    },
  },
} as const;

type Row = {
  id: string;
  number: string;
  revisions: { revision: number; submittedAt: Date; engineerSignature: { deletedAt: Date | null }; customerSignature: { deletedAt: Date | null } }[];
};

function record(sar: Row | null): SarRecord | null {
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

@Injectable()
export class CrmSarRecordsAdapter implements SarRecordsPort {
  constructor(private readonly prisma: PrismaService) {}

  async find(tenantId: string | null, jobOrderId: string) {
    return record(await this.prisma.serviceAcceptanceReport.findFirst({ where: { jobOrderId, ...(tenantId ? { tenantId } : {}) }, select: SELECT }));
  }

  async findMany(tenantId: string | null, jobOrderIds: string[]) {
    const found = new Map<string, SarRecord>();
    if (!jobOrderIds.length) return found;
    const sars = await this.prisma.serviceAcceptanceReport.findMany({ where: { jobOrderId: { in: jobOrderIds }, ...(tenantId ? { tenantId } : {}) }, select: SELECT });
    for (const sar of sars) {
      const r = record(sar);
      if (r) found.set(sar.jobOrderId, r);
    }
    return found;
  }

  async findLocked(tx: VerifiTx, tenantId: string | null, jobOrderId: string) {
    // Nexus's SAR save locks this row FOR UPDATE: a save in progress finishes first, a new one waits for tx.
    await tx.$queryRaw`SELECT id FROM job_orders WHERE id = ${jobOrderId}::uuid FOR SHARE`;
    const sar = await tx.serviceAcceptanceReport.findFirst({ where: { jobOrderId, ...(tenantId ? { tenantId } : {}) }, select: SELECT });
    const [latest] = sar?.revisions ?? [];
    // A signature removed since tx began makes this a serialization failure (409); one removed later waits for tx.
    if (latest) await tx.$queryRaw`SELECT id FROM files WHERE id IN (${latest.engineerSignatureFileId}::uuid, ${latest.customerSignatureFileId}::uuid) FOR SHARE`;
    return record(sar);
  }
}
