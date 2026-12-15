import type { Role } from "@nexus/verifi-shared";
import { openDB, type DBSchema, type IDBPDatabase } from "idb";

/** Who last used VeriFi on this phone, for opening the area without signal (0013 Q0013-3, option A). No token. */
export interface OfflineProfile {
  /** userId:tenantId */
  key: string;
  userId: string;
  tenantId: string | null;
  name: string;
  role: Role;
  savedAt: number;
  /** When the refresh cookie runs out (0005: 14 days after its last use); the profile stops working then. */
  expiresAt: number;
}

/** A photo taken on the phone, kept until the server has it (guide 9.4, 9.5). */
export interface QueuedPhoto {
  /** Made at capture and sent on every retry, so a replay stores the photo once. */
  clientId: string;
  /** Whose photo it is (OfflineProfile.key). */
  userKey: string;
  /** Their name, for the warning when someone else signs in on this phone (their profile may be gone by then). */
  userName: string;
  jobId: string;
  category: string;
  photo: Blob;
  capturedAt: string;
  sha256: string;
  latitude?: number;
  longitude?: number;
  locationAccuracy?: number;
  replacesId?: string;
  queuedAt: number;
  attempts: number;
  /** The last failure, shown with Retry now / Discard. */
  error: string | null;
}

/** A job as last read from the API, so it opens without signal (filled from M13). */
export interface JobSnapshot {
  id: string;
  userKey: string;
  savedAt: number;
  data: unknown;
}

interface VerifiDb extends DBSchema {
  profiles: { key: string; value: OfflineProfile };
  photos: { key: string; value: QueuedPhoto; indexes: { byQueuedAt: number } };
  jobs: { key: string; value: JobSnapshot };
}

export const DB_NAME = "nexus-verifi";
let opening: Promise<IDBPDatabase<VerifiDb>> | null = null;

export function verifiDb() {
  return (opening ??= openDB<VerifiDb>(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore("profiles", { keyPath: "key" });
      db.createObjectStore("photos", { keyPath: "clientId" }).createIndex("byQueuedAt", "queuedAt");
      db.createObjectStore("jobs", { keyPath: "id" });
    },
  }));
}

/** Everything VeriFi keeps on this phone, after the user agreed to lose any unsent photos. */
export async function clearDevice() {
  const tx = (await verifiDb()).transaction(["profiles", "photos", "jobs"], "readwrite");
  await Promise.all([tx.objectStore("profiles").clear(), tx.objectStore("photos").clear(), tx.objectStore("jobs").clear(), tx.done]);
}

/** Asks the browser not to evict VeriFi's storage when space runs low (queued photos live there). */
export async function keepStorage() {
  try {
    if (!(await navigator.storage?.persisted?.())) await navigator.storage?.persist?.();
  } catch {
    // Not offered by this browser: photos still queue, they can just be evicted under storage pressure.
  }
}
