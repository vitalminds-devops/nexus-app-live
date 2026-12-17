import { ApiError } from "@/lib/api";
import { verifiDb, type QueuedPhoto } from "./db";

export type NewPhoto = Omit<QueuedPhoto, "queuedAt" | "attempts" | "error">;

/** Saved before any upload is tried (guide 9.4), so a photo survives a closed app or a failed send. */
export async function queuePhoto(photo: NewPhoto, now = Date.now()) {
  await (await verifiDb()).put("photos", { ...photo, queuedAt: now, attempts: 0, error: null });
}

/**
 * One user's photos, oldest first (the order they are sent in). Another user's photos on the same phone stay stored
 * under their own key, hidden and never sent, until that user signs in again.
 */
export async function queuedPhotos(userKey: string) {
  return (await (await verifiDb()).getAllFromIndex("photos", "byQueuedAt")).filter((p) => p.userKey === userKey);
}

export async function unsentCount(userKey: string) {
  return (await queuedPhotos(userKey)).length;
}

export async function discardPhoto(clientId: string) {
  await (await verifiDb()).delete("photos", clientId);
}

/** Only on the user's explicit, destructive choice (sign-out's "Delete … and sign out"). */
export async function discardPhotos(userKey: string) {
  for (const photo of await queuedPhotos(userKey)) await discardPhoto(photo.clientId);
}

export interface SyncResult {
  sent: number;
  kept: number;
  /** Why sending stopped early: no signal, or the session was refused (sign in again; nothing is deleted). */
  stopped: "offline" | "signed-out" | null;
}

let running: Promise<SyncResult> | null = null;

/**
 * Sends the user's queued photos oldest first (or only `clientId`: Profile's "Retry now"); only a photo the server
 * accepted leaves the phone. One run at a time.
 */
export function syncPhotos(userKey: string, upload: (photo: QueuedPhoto) => Promise<unknown>, clientId?: string): Promise<SyncResult> {
  running ??= send(userKey, upload, clientId).finally(() => (running = null));
  return running;
}

async function send(userKey: string, upload: (photo: QueuedPhoto) => Promise<unknown>, clientId?: string): Promise<SyncResult> {
  const result: SyncResult = { sent: 0, kept: 0, stopped: null };
  for (const photo of (await queuedPhotos(userKey)).filter((p) => !clientId || p.clientId === clientId)) {
    try {
      await upload(photo);
      await discardPhoto(photo.clientId);
      result.sent++;
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      const error = e instanceof Error ? e.message : String(e);
      await (await verifiDb()).put("photos", { ...photo, attempts: photo.attempts + 1, error });
      result.kept++;
      // Kept for "Retry now" or "Discard"; only no signal or a refused session stops the rest from being tried.
      if (status === 0) return { ...result, stopped: "offline" };
      if (status === 401 || status === 403) return { ...result, stopped: "signed-out" };
    }
  }
  return result;
}
