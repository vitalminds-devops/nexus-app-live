// HTTP client for the Nexus API (docs/plan/WEB-UI.md § 1). The web never imports from apps/api.

const BASE = process.env.NEXT_PUBLIC_API_URL;
if (!BASE) throw new Error("NEXT_PUBLIC_API_URL is required (see apps/web/.env.example)");

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    /** The parsed JSON error body, for structured answers such as a transfer's `invalid` list. */
    readonly body?: unknown,
  ) {
    super(message);
  }
}

// 0005: the access token lives in memory only; the refresh token is an HttpOnly cookie the browser sends to /auth.
let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let signingOut: Promise<void> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

interface Tokens {
  accessToken: string;
  mustChangePassword: boolean;
}

/** One refresh at a time: parallel 401s wait for the same call instead of each rotating the token. */
export function refreshSession(): Promise<boolean> {
  if (signingOut) return Promise.resolve(false);
  if (refreshing) return refreshing;
  const request: Promise<boolean> = fetch(`${BASE}/auth/refresh`, { method: "POST", credentials: "include" })
    .then(async (res) => {
      const nextToken = res.ok ? ((await res.json()) as Tokens).accessToken : null;
      if (refreshing !== request) return false;
      setAccessToken(nextToken);
      return res.ok;
    })
    .catch(() => false)
    .finally(() => {
      if (refreshing === request) refreshing = null;
    });
  refreshing = request;
  return request;
}

type Body = object | FormData | undefined;

async function send(method: string, path: string, body: Body): Promise<Response> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (body !== undefined && !(body instanceof FormData)) headers["Content-Type"] = "application/json";
  return fetch(`${BASE}${path}`, {
    method,
    headers,
    credentials: "include",
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Calls the API; on 401 refreshes once and retries. Throws ApiError with the API's message. */
export async function api<T>(method: string, path: string, body?: Body): Promise<T> {
  let res = await send(method, path, body);
  if (res.status === 401 && !path.startsWith("/auth/") && (await refreshSession())) res = await send(method, path, body);
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string | string[]; code?: string };
    const message = Array.isArray(data.message) ? data.message.join(", ") : (data.message ?? res.statusText);
    throw new ApiError(res.status, message, data.code, data);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

/** A private file's bytes, fetched with the session token (retried once after a refresh, like `api`). */
export async function fetchFile(path: string): Promise<Blob> {
  let res = await send("GET", path, undefined);
  if (res.status === 401 && (await refreshSession())) res = await send("GET", path, undefined);
  if (!res.ok) throw new ApiError(res.status, "The file could not be downloaded");
  return res.blob();
}

/**
 * Downloads a private file (0006: files are never public) with the session token and hands it to the browser.
 * A plain link can't carry the Authorization header.
 */
export async function downloadFile(path: string, fileName: string) {
  const url = URL.createObjectURL(await fetchFile(path));
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function login(login: string, password: string) {
  const tokens = await api<Tokens>("POST", "/auth/login", { login, password });
  setAccessToken(tokens.accessToken);
  return tokens;
}

export async function changePassword(currentPassword: string, newPassword: string) {
  const tokens = await api<Tokens>("POST", "/auth/change-password", { currentPassword, newPassword });
  setAccessToken(tokens.accessToken);
  return tokens;
}

export function logout(): Promise<void> {
  signingOut ??= api("POST", "/auth/logout")
    .then(() => {
      // Ignore any refresh still in flight for the family the server just revoked.
      refreshing = null;
      setAccessToken(null);
    })
    .finally(() => { signingOut = null; });
  return signingOut;
}
