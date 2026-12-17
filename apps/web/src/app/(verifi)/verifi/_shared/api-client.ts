import { api, ApiError } from "@/lib/api";
import { noteServerTime } from "./device/clock";

// Guide 9.5: give up on a request after 20 s (an upload after 180 s) instead of hanging on a weak signal.
export const REQUEST_TIMEOUT_MS = 20_000;
export const UPLOAD_TIMEOUT_MS = 180_000;

/** Status 0: the request never got an answer (no signal, a timeout). Everything else is the API's own status. */
export const isOffline = (e: unknown) => e instanceof ApiError && e.status === 0;

/** Nexus's API client under /verifi, with a timeout, "no answer" as status 0, and the server's clock from every response. */
export async function verifiApi<T>(method: string, path: string, body?: object | FormData, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  try {
    return await api<T>(method, `/verifi${path}`, body, {
      signal: AbortSignal.timeout(timeoutMs),
      // Readable only when the API exposes Date to the web's origin (CORS), or on the same origin.
      onResponse: (res) => noteServerTime(res.headers.get("Date")),
    });
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, "No connection. It will be tried again when you have signal.");
  }
}
