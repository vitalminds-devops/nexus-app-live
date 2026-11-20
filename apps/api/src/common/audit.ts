import type { Prisma } from '../generated/prisma/client.js';

export interface AuditEntry {
  tenantId: string | null;
  action: string;
  entity: string;
  entityId: string;
  data?: Prisma.InputJsonValue;
  actorId: string;
}

/** Writes an audit row inside the caller's transaction, so the action and its record commit together. */
export function audit(tx: Prisma.TransactionClient, e: AuditEntry) {
  return tx.auditLog.create({
    data: {
      tenantId: e.tenantId,
      action: e.action,
      entity: e.entity,
      entityId: e.entityId,
      data: e.data,
      createdById: e.actorId,
    },
  });
}
