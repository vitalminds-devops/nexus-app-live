import { offlineDb, userKeyOf, withOfflineDb, type FieldProfile } from "./db";

// 0005: the refresh cookie lasts 14 days and is renewed each time it is used.
const REFRESH_COOKIE_MS = 14 * 24 * 60 * 60 * 1000;

/** localStorage key holding when this browser last signed out (set by the session on every sign-out). */
export const SIGNED_OUT_AT_KEY = "nexus-signed-out-at";

export function lastSignOut() {
  try {
    return Number(localStorage.getItem(SIGNED_OUT_AT_KEY)) || 0;
  } catch {
    return 0;
  }
}

interface SignedIn {
  id: string;
  tenantId: string | null;
  role: string;
  firstName: string;
  lastName: string;
  tenant: { id: string; name: string; timezone: string } | null;
}

/** Saved for technicians on every online start, so /today can open without signal. Nobody else gets one. */
export function rememberFieldProfile(me: SignedIn, now = Date.now()) {
  if (me.role !== "TECHNICIAN" || !me.tenant || !me.tenantId) return Promise.resolve();
  const profile: FieldProfile = {
    key: userKeyOf(me.id, me.tenantId),
    userId: me.id,
    tenantId: me.tenantId,
    firstName: me.firstName,
    lastName: me.lastName,
    role: "TECHNICIAN",
    tenant: { id: me.tenant.id, name: me.tenant.name, timezone: me.tenant.timezone },
    savedAt: now,
    expiresAt: now + REFRESH_COOKIE_MS,
  };
  return withOfflineDb(undefined, async (db) => {
    // One technician per phone at a time; another's unsent SAR saves stay under their own key.
    const tx = db.transaction("profiles", "readwrite");
    await tx.store.clear();
    await tx.store.put(profile);
    await tx.done;
  });
}

/** The profile /today may open with offline: not past the cookie's expiry, and saved after this browser's last sign-out. */
export function fieldProfile(now = Date.now(), signedOutAt = lastSignOut()): Promise<FieldProfile | null> {
  return withOfflineDb(null, async (db) => {
    const [profile] = await db.getAll("profiles");
    return profile && profile.expiresAt > now && profile.savedAt > signedOutAt ? profile : null;
  });
}

/**
 * Signed out or refused: forget who was signed in, what was read and the drafts. A signed SAR waiting to send, or
 * refused, stays for its owner with its draft (0013 § 20: nothing lost silently).
 */
export async function forgetFieldUser(userKey?: string) {
  if (typeof indexedDB === "undefined") return;
  const db = await offlineDb();
  const tx = db.transaction(["profiles", "reads", "sarDrafts", "sarSaves"], "readwrite");
  const kept = new Set(await tx.objectStore("sarSaves").getAllKeys());
  await tx.objectStore("profiles").clear();
  for (const store of ["reads", "sarDrafts"] as const) {
    const keys = userKey ? await tx.objectStore(store).index("byUser").getAllKeys(userKey) : await tx.objectStore(store).getAllKeys();
    for (const key of keys) if (!kept.has(key)) await tx.objectStore(store).delete(key);
  }
  await tx.done;
}
