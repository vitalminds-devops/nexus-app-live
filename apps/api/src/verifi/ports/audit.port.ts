export const AUDIT_PORT = Symbol('AUDIT_PORT');
/** Nexus audit log (section 6.10). `tx` is the caller's open transaction, so the action and its record commit together. */
export interface AuditPort {
  record(tx: unknown, entry: { tenantId: string | null; actorId: string; action: string; entityId: string; data?: unknown }): Promise<void>;
}
