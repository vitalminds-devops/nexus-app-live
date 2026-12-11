import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { setTimeout } from "node:timers/promises";

const api = process.env.SMOKE_API ?? "http://localhost:3000";
const web = process.env.SMOKE_WEB ?? "http://localhost:3001";
const storage = process.env.SMOKE_STORAGE ?? "http://localhost:9000";
const { SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD } = process.env;
assert(SUPER_ADMIN_EMAIL && SUPER_ADMIN_PASSWORD, "Bootstrap the rehearsal administrator first");

async function request(method, path, status, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  const response = await fetch(`${api}${path}`, { method, headers, body, signal: AbortSignal.timeout(10_000) });
  assert.equal(response.status, status, `${method} ${path} returned HTTP ${response.status}, expected ${status}`);
  return response;
}

async function json(...args) {
  return (await request(...args)).json();
}

async function signIn(login, password) {
  const session = await json("POST", "/auth/login", 200, { body: { login, password } });
  assert.equal(session.mustChangePassword, true, `${login} must complete first sign-in`);
  const newPassword = `Smoke-${randomBytes(24).toString("hex")}`;
  const changed = await json("POST", "/auth/change-password", 200, {
    token: session.accessToken,
    body: { currentPassword: password, newPassword },
  });
  assert.equal(changed.mustChangePassword, false);
  return changed.accessToken;
}

async function checkWeb() {
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await fetch(`${web}/login`, { signal: AbortSignal.timeout(5_000) }).catch(() => null);
    if (response?.ok && (await response.text()).includes("Sign in")) return;
    await setTimeout(1_000);
  }
  assert.fail("The web container did not serve the sign-in page");
}

await checkWeb();
const root = await signIn(SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD);
const { role } = await json("GET", "/auth/me", 200, { token: root });
assert.equal(role, "SUPER_ADMIN");

const tenant = await json("POST", "/tenants", 201, {
  token: root,
  body: { name: "Foundation rehearsal", slug: "foundation-rehearsal" },
});
const otherTenant = await json("POST", "/tenants", 201, {
  token: root,
  body: { name: "Second rehearsal tenant", slug: "foundation-isolation" },
});
const settings = { timezone: "Asia/Singapore", serviceArea: ["0402100000"], primaryColor: "#163b54" };
await request("PATCH", `/tenants/${tenant.id}`, 200, { token: root, body: settings });
const saved = await json("GET", `/tenants/${tenant.id}`, 200, { token: root });
for (const [key, value] of Object.entries(settings)) assert.deepEqual(saved[key], value);

async function createStaff(role, tenantId, username) {
  const { temporaryPassword } = await json("POST", "/users", 201, {
    token: root,
    body: { role, tenantId, username, firstName: "Rehearsal", lastName: "Staff" },
  });
  const token = await signIn(username, temporaryPassword);
  const user = await json("GET", "/auth/me", 200, { token });
  assert.equal(user.role, role);
  assert.equal(user.tenantId, tenantId);
  return token;
}

const staff = {};
for (const role of ["ADMIN", "DISPATCH", "VIEWER", "SALES_SUPPORT", "SALES_AGENT", "BC_OFFICER", "TECHNICIAN", "INVENTORY_STAFF"]) {
  staff[role] = await createStaff(role, tenant.id, `staff-${role.toLowerCase()}`);
}
const outsider = await createStaff("ADMIN", otherTenant.id, "other-admin");
console.log("First sign-in and password change passed for every role. Tenant settings persisted.");

const customerInput = { firstName: "Example", lastName: "Customer" };
await request("POST", "/customers", 403, { token: staff.VIEWER, body: customerInput });
const customer = await json("POST", "/customers", 201, { token: staff.ADMIN, body: customerInput });
const order = await json("POST", "/job-orders", 201, {
  token: staff.DISPATCH,
  body: { type: "REPAIR", customerId: customer.id },
});
const [entry] = await json("GET", `/job-orders/${order.id}/history`, 200, { token: staff.VIEWER });
assert.equal(entry.toStatus, "FOR_DISPATCH");
await request("GET", `/job-orders/${order.id}`, 404, { token: outsider });
console.log("Customer and job-order history passed. Read-only and cross-tenant access were denied.");

const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489", "hex");
const logo = new FormData();
logo.set("file", new Blob([png], { type: "image/png" }), "rehearsal.png");
const logoPath = `/tenants/${tenant.id}/logo`;
const { logoFileId } = await json("PUT", logoPath, 200, { token: staff.ADMIN, body: logo });
assert(logoFileId);
const download = await request("GET", logoPath, 200, { token: staff.DISPATCH });
assert.equal(download.headers.get("content-type"), "image/png");
assert.deepEqual(Buffer.from(await download.arrayBuffer()), png);
await request("GET", logoPath, 401);
await request("GET", logoPath, 404, { token: outsider });
const direct = await fetch(`${storage}/nexus/${tenant.id}/${logoFileId}`, { signal: AbortSignal.timeout(10_000) });
assert.equal(direct.status, 403, "MinIO must deny anonymous access to the uploaded object");
console.log("The private logo round-tripped through MinIO. Anonymous and cross-tenant reads were denied.");
