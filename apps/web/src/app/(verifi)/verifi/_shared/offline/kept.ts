import { ApiError } from "@/lib/api";
import { verifiDb } from "./db";

/**
 * A read kept on the phone in VeriFi's `jobs` store (guide 9.5: job snapshots), so a job opens without signal. Online
 * it reads and saves; with no answer from the server it returns the saved copy. A real API error is never hidden.
 * Forgotten with the user (sign-out, refused session, another user).
 */
export async function keptRead<T>(userKey: string, id: string, read: () => Promise<T>): Promise<T> {
  try {
    const data = await read();
    await (await verifiDb()).put("jobs", { id: `${userKey}|${id}`, userKey, savedAt: Date.now(), data }).catch(() => undefined);
    return data;
  } catch (e) {
    if (e instanceof ApiError && e.status !== 0) throw e;
    const saved = await (await verifiDb()).get("jobs", `${userKey}|${id}`).catch(() => undefined);
    if (saved) return saved.data as T;
    throw e;
  }
}
