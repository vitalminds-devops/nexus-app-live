import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { setTimeout } from "node:timers/promises";

const api = process.env.SMOKE_API ?? "http://localhost:3000";
const web = process.env.SMOKE_WEB ?? "http://localhost:3001";
export const storage = process.env.SMOKE_STORAGE ?? "http://localhost:9000";

export async function request(method, path, status, { token, body, cookie } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;
  if (body && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  const response = await fetch(`${api}${path}`, { method, headers, body, signal: AbortSignal.timeout(10_000) });
  assert.equal(response.status, status, `${method} ${path} returned HTTP ${response.status}, expected ${status}`);
  return response;
}

export async function json(...args) {
  return (await request(...args)).json();
}

async function signIn(login, password) {
  const session = await json("POST", "/auth/login", 200, { body: { login, password } });
  assert.equal(session.mustChangePassword, true, `${login} must complete first sign-in`);
  const newPassword = `Smoke-${randomBytes(24).toString("hex")}`;
  const response = await request("POST", "/auth/change-password", 200, {
    token: session.accessToken,
    body: { currentPassword: password, newPassword },
  });
  const changed = await response.json();
  assert.equal(changed.mustChangePassword, false);
  return { token: changed.accessToken, refreshCookie: response.headers.get("set-cookie") };
}

async function checkWeb() {
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await fetch(`${web}/login`, { signal: AbortSignal.timeout(5_000) }).catch(() => null);
    if (response?.ok && (await response.text()).includes("Sign in")) return;
    await setTimeout(1_000);
  }
  assert.fail("The web container did not serve the sign-in page");
}

export async function bootstrap() {
  const { SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD } = process.env;
  assert(SUPER_ADMIN_EMAIL && SUPER_ADMIN_PASSWORD, "Bootstrap the rehearsal administrator first");
  await checkWeb();
  return (await signIn(SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD)).token;
}

export async function createStaff(root, role, tenantId, username) {
  const { temporaryPassword } = await json("POST", "/users", 201, {
    token: root,
    body: { role, tenantId, username, firstName: "Rehearsal", lastName: "Staff" },
  });
  const { token, refreshCookie } = await signIn(username, temporaryPassword);
  const user = await json("GET", "/auth/me", 200, { token });
  assert.equal(user.role, role);
  assert.equal(user.tenantId, tenantId);
  return { token, user, refreshCookie };
}
