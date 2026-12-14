import { Injectable } from '@nestjs/common';
import { audit } from '../../common/audit.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuditPort, AuditRecord } from '../ports/audit.port.js';

@Injectable()
export class CrmAuditAdapter implements AuditPort {
  // Nexus namespaces audit actions (user.create, collections.reopen); VeriFi keeps its action names under verifi.
  async record(tx: unknown, e: AuditRecord) {
    await audit(tx as Prisma.TransactionClient, {
      tenantId: e.tenantId,
      action: `verifi.${e.action}`,
      entity: e.entity,
      entityId: e.entityId,
      data: e.data as Prisma.InputJsonValue | undefined,
      actorId: e.actorId,
    });
  }
}
