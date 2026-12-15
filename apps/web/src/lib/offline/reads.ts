import { ApiError } from "../api";
import { itemKey, withOfflineDb } from "./db";

/**
 * A GET that keeps its last answer on the phone: online it reads and saves; without an answer from the server (no
 * signal, a timeout) it returns the saved copy, else throws as before. A real API error (4xx/5xx) is never hidden.
 */
export async function offlineRead<T>(userKey: string | null, name: string, read: () => Promise<T>): Promise<T> {
  if (!userKey) return read();
  const key = itemKey(userKey, name);
  try {
    const data = await read();
    await withOfflineDb(undefined, (db) => db.put("reads", { key, userKey, data, savedAt: Date.now() }).then(() => undefined));
    return data;
  } catch (e) {
    if (e instanceof ApiError && e.status !== 0) throw e;
    const saved = await withOfflineDb(undefined, (db) => db.get("reads", key));
    if (saved) return saved.data as T;
    throw e;
  }
}
