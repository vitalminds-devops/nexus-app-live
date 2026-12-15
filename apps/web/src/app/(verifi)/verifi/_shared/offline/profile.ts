import { SIGNED_OUT_AT_KEY } from "@/lib/session";
import { verifiDb, type OfflineProfile } from "./db";

// 0005: the refresh cookie lasts 14 days and is renewed each time it is used (every online start).
const REFRESH_COOKIE_MS = 14 * 24 * 60 * 60 * 1000;

export const profileKey = (userId: string, tenantId: string | null) => `${userId}:${tenantId ?? "platform"}`;

/** Saved on every online start, so the area can open without signal later. */
export async function rememberProfile(user: Pick<OfflineProfile, "userId" | "tenantId" | "name" | "role">, now = Date.now()) {
  const profile: OfflineProfile = { ...user, key: profileKey(user.userId, user.tenantId), savedAt: now, expiresAt: now + REFRESH_COOKIE_MS };
  await (await verifiDb()).put("profiles", profile);
  return profile;
}

/** The most recently saved profile, whether or not it may still be used. */
export async function lastProfile(): Promise<OfflineProfile | null> {
  const all = await (await verifiDb()).getAll("profiles");
  return all.sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
}

/** The profile the area may open with offline: not past the cookie's expiry, and saved after this browser's last sign-out. */
export async function offlineProfile(now = Date.now(), signedOutAt = lastSignOut()): Promise<OfflineProfile | null> {
  const profile = await lastProfile();
  return profile && profile.expiresAt > now && profile.savedAt > signedOutAt ? profile : null;
}

/** The server refused the session: forget who was signed in and their cached jobs. Unsent photos stay until that user, or another after a warning, signs in. */
export async function forgetUser() {
  const tx = (await verifiDb()).transaction(["profiles", "jobs"], "readwrite");
  await Promise.all([tx.objectStore("profiles").clear(), tx.objectStore("jobs").clear(), tx.done]);
}

/** When this browser last signed out of Nexus (from any page), 0 if never. */
export function lastSignOut() {
  try {
    return Number(localStorage.getItem(SIGNED_OUT_AT_KEY)) || 0;
  } catch {
    return 0;
  }
}
