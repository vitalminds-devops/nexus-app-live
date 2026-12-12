import assert from "node:assert/strict";
import { bootstrap, createStaff, json, request, storage } from "./compose-smoke.mjs";

const root = await bootstrap();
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

const staff = {};
let viewerCookie;
for (const role of ["ADMIN", "DISPATCH", "VIEWER", "SALES_SUPPORT", "SALES_AGENT", "BC_OFFICER", "TECHNICIAN", "INVENTORY_STAFF"]) {
  const { token, refreshCookie } = await createStaff(root, role, tenant.id, `staff-${role.toLowerCase()}`);
  staff[role] = token;
  if (role === "VIEWER") viewerCookie = refreshCookie;
}
const { token: outsider } = await createStaff(root, "ADMIN", otherTenant.id, "other-admin");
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

await request("GET", "/surveys", 403, { token: staff.SALES_AGENT });
await request("GET", "/surveys", 200, { token: staff.BC_OFFICER });

assert.match(viewerCookie, /^nx_rt=.+;.*HttpOnly/i);
assert.match(viewerCookie, /;\s*Secure(?:;|$)/i);
assert.match(viewerCookie, /;\s*SameSite=Strict(?:;|$)/i);
assert.match(viewerCookie, /;\s*Path=\/auth(?:;|$)/i);
const original = viewerCookie.split(";")[0];
const refreshed = await request("POST", "/auth/refresh", 200, { cookie: original });
const successor = refreshed.headers.get("set-cookie")?.split(";")[0];
assert(successor?.startsWith("nx_rt="));
assert.notEqual(successor, original);
const { accessToken } = await refreshed.json();
const refreshedViewer = await json("GET", "/auth/me", 200, { token: accessToken });
assert.equal(refreshedViewer.role, "VIEWER");
assert.equal(refreshedViewer.tenantId, tenant.id);
const signedOut = await request("POST", "/auth/logout", 204, { cookie: successor });
assert.match(signedOut.headers.get("set-cookie"), /^nx_rt=;/);
await request("POST", "/auth/refresh", 401, { cookie: successor });
console.log("Business Center role access and refresh rotation followed by logout passed.");

const lifecycle = await createStaff(root, "VIEWER", tenant.id, "lifecycle-viewer");
const lifecyclePath = `/users/${lifecycle.user.id}`;
const lifecycleCookie = lifecycle.refreshCookie.split(";")[0];
await request("PATCH", lifecyclePath, 200, { token: staff.ADMIN, body: { firstName: "Updated" } });
const rotatedLifecycle = await request("POST", "/auth/refresh", 200, { cookie: lifecycleCookie });
const lifecycleSuccessor = rotatedLifecycle.headers.get("set-cookie")?.split(";")[0];
assert(lifecycleSuccessor?.startsWith("nx_rt="));
const session = await rotatedLifecycle.json();
await request("PATCH", lifecyclePath, 200, { token: staff.ADMIN, body: { role: "DISPATCH", isActive: false } });
const inactive = await json("GET", lifecyclePath, 200, { token: staff.ADMIN });
assert.equal(inactive.firstName, "Updated");
assert.equal(inactive.role, "DISPATCH");
assert.equal(inactive.isActive, false);
await request("PATCH", lifecyclePath, 200, { token: staff.ADMIN, body: { isActive: true } });
assert.equal((await json("GET", lifecyclePath, 200, { token: staff.ADMIN })).isActive, true);
await request("GET", "/auth/me", 401, { token: session.accessToken });
await request("POST", "/auth/refresh", 401, { cookie: lifecycleSuccessor });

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
