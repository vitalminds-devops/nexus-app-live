import { ApiError } from "../api";
import { itemKey, offlineDb, type SarDraft, type SarSave } from "./db";

// M12A: the Nexus SAR without signal (decision 0013 § 20). Nexus's rules don't change: a technician submits only on
// the dispatch day, and editing clears both signatures (Q0013-2); the server checks both when the save arrives.

export async function loadSarDraft(userKey: string, jobOrderId: string) {
  return (await offlineDb()).get("sarDrafts", itemKey(userKey, jobOrderId));
}

export async function saveSarDraft(draft: Omit<SarDraft, "key" | "savedAt">) {
  await (await offlineDb()).put("sarDrafts", { ...draft, key: itemKey(draft.userKey, draft.jobOrderId), savedAt: Date.now() });
}

export async function discardSarDraft(userKey: string, jobOrderId: string) {
  await (await offlineDb()).delete("sarDrafts", itemKey(userKey, jobOrderId));
}

/** Submitted without signal: kept until the server has it, the user deletes it, or it is refused (then the draft stays). */
export async function queueSarSave(userKey: string, jobOrderId: string, body: SarSave["body"]) {
  await (await offlineDb()).put("sarSaves", {
    key: itemKey(userKey, jobOrderId),
    userKey,
    jobOrderId,
    body,
    queuedAt: Date.now(),
    attempts: 0,
    refused: null,
    error: null,
  });
}

export async function sarSave(userKey: string, jobOrderId: string) {
  return (await offlineDb()).get("sarSaves", itemKey(userKey, jobOrderId));
}

/** One user's saves, oldest first. Another technician's stay hidden and unsent until they sign in again. */
export async function sarSaves(userKey: string) {
  return (await (await offlineDb()).getAllFromIndex("sarSaves", "byUser", userKey)).sort((a, b) => a.queuedAt - b.queuedAt);
}

/** Saves still to send (not refused). */
export async function unsentSarSaves(userKey: string) {
  return (await sarSaves(userKey)).filter((s) => !s.refused).length;
}

/** Deleting is the user's explicit choice; the draft goes with it. */
export async function discardSarSave(userKey: string, jobOrderId: string) {
  const db = await offlineDb();
  await db.delete("sarSaves", itemKey(userKey, jobOrderId));
  await db.delete("sarDrafts", itemKey(userKey, jobOrderId));
}

/** Sign-out's "Delete … and sign out": the saves still waiting to send. Refused ones keep their draft and notice. */
export async function discardSarSaves(userKey: string) {
  for (const save of await sarSaves(userKey)) if (!save.refused) await discardSarSave(userKey, save.jobOrderId);
}

export interface SarSyncResult {
  sent: number;
  /** Refused for good this run (past the dispatch day, changed meanwhile, invalid): draft kept, user told. */
  refused: number;
  stopped: "offline" | "signed-out" | null;
}

/** The server's answer to a queued save, as what the technician should do about it. */
export function refusalOf(e: unknown): SarSave["refused"] | "retry" | "signed-out" {
  if (!(e instanceof ApiError) || e.status === 0 || e.status >= 500 || e.status === 429) return "retry";
  if (e.status === 401 || e.status === 403) return "signed-out";
  // A technician's SAR is theirs only on the dispatch day (and while assigned); after that Nexus answers 404.
  if (e.status === 404) return "past-dispatch-day";
  if (e.status === 409) return "changed";
  return "invalid";
}

let running: Promise<SarSyncResult> | null = null;

/** Sends one user's queued saves, oldest first. A sent save removes its draft; a refused one keeps it. One run at a time. */
export function syncSarSaves(userKey: string, send: (save: SarSave) => Promise<unknown>): Promise<SarSyncResult> {
  running ??= run(userKey, send).finally(() => (running = null));
  return running;
}

async function run(userKey: string, send: (save: SarSave) => Promise<unknown>): Promise<SarSyncResult> {
  const result: SarSyncResult = { sent: 0, refused: 0, stopped: null };
  const db = await offlineDb();
  for (const save of (await sarSaves(userKey)).filter((s) => !s.refused)) {
    try {
      await send(save);
      await db.delete("sarSaves", save.key);
      await db.delete("sarDrafts", save.key);
      result.sent++;
    } catch (e) {
      const outcome = refusalOf(e);
      const error = e instanceof Error ? e.message : String(e);
      const refused = outcome === "retry" || outcome === "signed-out" ? null : outcome;
      await db.put("sarSaves", { ...save, attempts: save.attempts + 1, error, refused });
      if (refused) result.refused++;
      if (outcome === "signed-out") return { ...result, stopped: "signed-out" };
      if (outcome === "retry" && (!(e instanceof ApiError) || e.status === 0)) return { ...result, stopped: "offline" };
    }
  }
  return result;
}
