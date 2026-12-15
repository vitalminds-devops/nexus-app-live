import { ApiError } from "@/lib/api";
import { verifiDb, type QueuedPhoto } from "./db";

export type NewPhoto = Omit<QueuedPhoto, "queuedAt" | "attempts" | "error">;

/** Saved before any upload is tried (guide 9.4), so a photo survives a closed app or a failed send. */
export async function queuePhoto(photo: NewPhoto, now = Date.now()) {
  await (await verifiDb()).put("photos", { ...photo, queuedAt: now, attempts: 0, error: null });
}

/** Oldest first, the order they are sent in. */
export async function queuedPhotos() {
  return (await verifiDb()).getAllFromIndex("photos", "byQueuedAt");
}

export async function unsentCount() {
  return (await verifiDb()).count("photos");
}

export async function discardPhoto(clientId: string) {
  await (await verifiDb()).delete("photos", clientId);
}

/** Unsent photos of anyone but `userKey`: they can't be sent by this user, so they are kept only until someone decides. */
export async function othersPhotos(userKey: string) {
  return (await queuedPhotos()).filter((p) => p.userKey !== userKey);
}

export async function discardOthersPhotos(userKey: string) {
  const db = await verifiDb();
  for (const photo of await othersPhotos(userKey)) await db.delete("photos", photo.clientId);
}

export interface SyncResult {
  sent: number;
  kept: number;
  /** Why sending stopped early: no signal, or the session was refused (sign in again; nothing is deleted). */
  stopped: "offline" | "signed-out" | null;
}

let running: Promise<SyncResult> | null = null;

/** Sends queued photos oldest first; only a photo the server accepted leaves the phone. One run at a time. */
export function syncPhotos(upload: (photo: QueuedPhoto) => Promise<unknown>): Promise<SyncResult> {
  running ??= send(upload).finally(() => (running = null));
  return running;
}

async function send(upload: (photo: QueuedPhoto) => Promise<unknown>): Promise<SyncResult> {
  const result: SyncResult = { sent: 0, kept: 0, stopped: null };
  for (const photo of await queuedPhotos()) {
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
