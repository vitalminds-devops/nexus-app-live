import { openDB, type DBSchema, type IDBPDatabase } from "idb";

// Nexus's own offline store (decision 0013 § 20, M12A): technicians' Today page and SAR without signal. VeriFi keeps its
// photo store separately (`nexus-verifi`); it reuses this one for the SAR.

/** Who used the Today page last, for opening it without signal (0013 Q0013-3, option A, extended to /today). No token. */
export interface FieldProfile {
  /** userId:tenantId */
  key: string;
  userId: string;
  tenantId: string;
  firstName: string;
  lastName: string;
  role: "TECHNICIAN";
  tenant: { id: string; name: string; timezone: string };
  savedAt: number;
  /** The refresh cookie's expiry (0005: 14 days after its last use). */
  expiresAt: number;
}

/** A GET answer kept for reading without signal: today's list, a job order, its SAR. */
export interface CachedRead {
  /** userKey|name */
  key: string;
  userKey: string;
  data: unknown;
  savedAt: number;
}

/** The SAR form as last typed, saved 500 ms after each change (guide 9.5). */
export interface SarDraft {
  /** userKey|jobOrderId */
  key: string;
  userKey: string;
  jobOrderId: string;
  /** The revision the draft corrects (0 for a new SAR). */
  revision: number;
  fields: Record<string, string>;
  materials: unknown[];
  signatures: { engineerSignature: string; customerSignature: string };
  savedAt: number;
}

/** A signed SAR submitted without signal, sent when it returns. Kept until the server accepts it or the user deletes it. */
export interface SarSave {
  /** userKey|jobOrderId */
  key: string;
  userKey: string;
  jobOrderId: string;
  /** The PUT /job-orders/:id/sar body. */
  body: { expectedRevision: number } & Record<string, unknown>;
  queuedAt: number;
  attempts: number;
  /** Set when the server refused it for good (not for no signal): the draft is kept and the user is told what to do. */
  refused: "past-dispatch-day" | "changed" | "invalid" | null;
  error: string | null;
}

interface OfflineDb extends DBSchema {
  profiles: { key: string; value: FieldProfile };
  reads: { key: string; value: CachedRead; indexes: { byUser: string } };
  sarDrafts: { key: string; value: SarDraft; indexes: { byUser: string } };
  sarSaves: { key: string; value: SarSave; indexes: { byUser: string } };
}

export const OFFLINE_DB = "nexus-offline";
let opening: Promise<IDBPDatabase<OfflineDb>> | null = null;

export function offlineDb() {
  return (opening ??= openDB<OfflineDb>(OFFLINE_DB, 1, {
    upgrade(db) {
      db.createObjectStore("profiles", { keyPath: "key" });
      db.createObjectStore("reads", { keyPath: "key" }).createIndex("byUser", "userKey");
      db.createObjectStore("sarDrafts", { keyPath: "key" }).createIndex("byUser", "userKey");
      db.createObjectStore("sarSaves", { keyPath: "key" }).createIndex("byUser", "userKey");
    },
  }));
}

export const userKeyOf = (userId: string, tenantId: string | null) => `${userId}:${tenantId ?? "platform"}`;
export const itemKey = (userKey: string, id: string) => `${userKey}|${id}`;

/** IndexedDB may be missing or blocked (private windows, some test runners): offline features then simply don't apply. */
export async function withOfflineDb<T>(fallback: T, work: (db: IDBPDatabase<OfflineDb>) => Promise<T>): Promise<T> {
  if (typeof indexedDB === "undefined") return fallback;
  try {
    return await work(await offlineDb());
  } catch {
    return fallback;
  }
}
