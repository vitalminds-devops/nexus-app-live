export const AUDIT_PORT = Symbol('AUDIT_PORT');

export interface AuditRecord {
  tenantId: string | null;
  actorId: string;
  /** A VeriFi action name from section 6.10, e.g. INVENTORY_JOB_LINKED; the adapter namespaces it. */
  action: string;
  entity: string;
  entityId: string;
  data?: Record<string, unknown>;
}

/** Nexus audit log (section 6.10). `tx` is the caller's open transaction, so the action and its record commit together. */
export interface AuditPort {
  record(tx: unknown, entry: AuditRecord): Promise<void>;
}
