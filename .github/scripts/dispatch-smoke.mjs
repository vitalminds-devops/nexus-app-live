import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { bootstrap, createStaff, json, request, storage } from "./compose-smoke.mjs";

// Two synthetic ink strokes in 32 × 24 PNGs.
const engineerSignature = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAYAAACbU/80AAAAn0lEQVR4AcXBORICQQzAQMn//7MgINiiOLzRdNsTBw03qGypbAw3VKhsVKj8M7yobFSobFSo/DK8VKhsVKhsVKh8M1xUqGxUqGxUqHwyvKlQ2ahQ2ahQeTd8UKGyUaGyUaFyNXxRobJRobJRcTX8UKGyUaFy1/BHhcpGhcodw0KFykaFypY9cdBw2HDYcNhw2HDYcNhw2HDYcNhw2HDYA9uZUy01GBGNAAAAAElFTkSuQmCC";
const customerSignature = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAYAAACbU/80AAAAn0lEQVR4AcXBORICQQzAQMn//7MgINiiOLzRdNsTBw2HDYcNhw2HDTeobKlsDDdUqGxUqPwzvKhsVKhsVKj8MrxUqGxUqGxUqHwzXFSobFSobFSofDK8qVDZqFDZqFB5N3xQobJRobJRoXI1fFGhslGhslFxNfxQobJRoXLX8EeFykaFyh3DQoXKRoXKlj1x0HDYcNhw2HDYcNhw2HDYA5REUy2C5ZKaAAAAAElFTkSuQmCC";

const root = await bootstrap();
const tenant = await json("POST", "/tenants", 201, {
  token: root, body: { name: "Dispatch rehearsal", slug: "dispatch-rehearsal" },
});
const provinceCode = "1705200000";
await request("PATCH", `/tenants/${tenant.id}`, 200, {
  token: root, body: { timezone: "Asia/Manila", serviceArea: [provinceCode] },
});
const staff = (role, username) => createStaff(root, role, tenant.id, `dispatch-${username}`);
const { token: admin } = await staff("ADMIN", "admin");
const { token: dispatch } = await staff("DISPATCH", "staff");
const leader = await staff("TECHNICIAN", "leader");
const member = await staff("TECHNICIAN", "member");
const nextLeader = await staff("TECHNICIAN", "next-leader");
const nextMember = await staff("TECHNICIAN", "next-member");

const get = (path, token = dispatch) => json("GET", path, 200, { token });
const post = (path, body, token = dispatch) => json("POST", path, 201, { token, body });
const makeCrew = (name, lead, tech) => post("/crews", { name, leaderId: lead.user.id, memberIds: [tech.user.id] });
const originalCrew = await makeCrew("Rehearsal Alpha", leader, member);
const replacementCrew = await makeCrew("Rehearsal Bravo", nextLeader, nextMember);
const customer = await post("/customers", {
  firstName: "Example", lastName: "Visit", provinceCode,
  cityCode: "1705205000", barangayCode: "1705205001", street: "1 Rehearsal Street",
}, admin);
const order = await post("/job-orders", { customerId: customer.id, type: "VISIT" });
const orderPath = `/job-orders/${order.id}`;
const move = (body) => json("POST", `${orderPath}/transitions`, 200, { token: dispatch, body });
assert.equal(order.status, "FOR_DISPATCH");
await move({ to: "DISPATCHED", crewId: originalCrew.id, remarks: "Use side gate" });
const [attempt] = await get(`${orderPath}/dispatches`);
const day = attempt.dispatchDate.slice(0, 10);
assert.equal(attempt.crewId, originalCrew.id);
assert.deepEqual((await get(`/dispatches?date=${day}`)).map((row) => row.id), [attempt.id]);

async function checkToday(technicians, expected) {
  for (const { token } of technicians) {
    const rows = await get("/technician/today", token);
    assert.deepEqual(rows.map(({ id, statusAtEnd }) => ({ id, statusAtEnd })), expected);
  }
}

const open = [{ id: attempt.id, statusAtEnd: null }];
await checkToday([leader, member], open);
await checkToday([nextLeader, nextMember], []);
const editDispatch = (status, body) => request("PUT", `${orderPath}/dispatch`, status, {
  token: dispatch, body: { expectedDispatchId: attempt.id, ...body },
});
await editDispatch(200, { crewId: replacementCrew.id });
const attempts = await get(`${orderPath}/dispatches`);
assert.equal(attempts.length, 1);
const [updated] = attempts;
assert.equal(updated.id, attempt.id);
assert.equal(updated.crewId, replacementCrew.id);
assert.equal(updated.leaderId, nextLeader.user.id);
assert.deepEqual(updated.members.map((row) => row.userId), [nextMember.user.id]);
assert.equal(updated.remarks, "Use side gate");
assert.equal(updated.dispatchedAt, attempt.dispatchedAt);
assert.equal(updated.dispatchDate, attempt.dispatchDate);
await checkToday([leader, member], []);
await checkToday([nextLeader, nextMember], open);

const future = new Date(Date.parse(attempt.dispatchedAt) + 2 * 86_400_000).toISOString();
const futureDay = new Date(Date.parse(attempt.dispatchDate) + 2 * 86_400_000).toISOString().slice(0, 10);
await editDispatch(200, { dispatchedAt: future });
const futureAttempts = await get(`${orderPath}/dispatches`);
assert.equal(futureAttempts.length, 1);
assert.equal(futureAttempts[0].id, attempt.id);
assert.equal(futureAttempts[0].dispatchedAt, future);
assert.equal(futureAttempts[0].dispatchDate.slice(0, 10), futureDay);
assert.equal(futureAttempts[0].crewId, null);
assert.deepEqual((await get(`/dispatches?date=${day}`)).map((row) => row.id), []);
assert.deepEqual((await get(`/dispatches?date=${futureDay}`)).map((row) => row.id), [attempt.id]);
await checkToday([leader, member, nextLeader, nextMember], []);

const historyBefore = await get(`${orderPath}/history`);
await editDispatch(400, { dispatchedAt: attempt.dispatchedAt, crewId: replacementCrew.id, memberIds: [] });
assert.deepEqual(await get(`${orderPath}/dispatches`), futureAttempts);
assert.equal((await get(orderPath)).dispatchedAt, future);
assert.deepEqual(await get(`${orderPath}/history`), historyBefore);

await editDispatch(200, { dispatchedAt: attempt.dispatchedAt, crewId: replacementCrew.id });
const [restored] = await get(`${orderPath}/dispatches`);
assert.equal(restored.id, attempt.id);
assert.equal(restored.dispatchedAt, attempt.dispatchedAt);
assert.equal(restored.dispatchDate, attempt.dispatchDate);
assert.equal((await get(orderPath)).dispatchedAt, attempt.dispatchedAt);
assert.equal(restored.crewId, replacementCrew.id);
assert.equal(restored.leaderId, nextLeader.user.id);
assert.deepEqual(restored.members.map((row) => row.userId), [nextMember.user.id]);
assert.equal(restored.remarks, "Use side gate");
assert.deepEqual((await get(`/dispatches?date=${day}`)).map((row) => row.id), [attempt.id]);
assert.deepEqual((await get(`/dispatches?date=${futureDay}`)).map((row) => row.id), []);
await checkToday([leader, member], []);
await checkToday([nextLeader, nextMember], open);
console.log("Dispatch assignment, rescheduling, roster validation and technician handoff passed.");

const evidence = await readFile(new URL("../../apps/web/e2e/fixtures/sample.pdf", import.meta.url));
const form = new FormData();
form.set("file", new Blob([evidence], { type: "application/pdf" }), "visit-evidence.pdf");
const technicianUpload = `/technician${orderPath}/attachments`;
const file = await post(technicianUpload, form, nextMember.token);
const filePath = `${orderPath}/attachments/${file.id}`;
const downloaded = await request("GET", filePath, 200, { token: nextMember.token });
assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), evidence);
await request("GET", filePath, 401);
await request("POST", technicianUpload, 404, { token: member.token, body: form });
const anonymous = await fetch(`${storage}/nexus/${tenant.id}/${file.id}`, { signal: AbortSignal.timeout(10_000) });
assert.equal(anonymous.status, 403, "MinIO must deny anonymous access to evidence");

const sarPath = `${orderPath}/sar`;
const sar = await json("PUT", sarPath, 200, { token: nextMember.token, body: {
  expectedRevision: 0, materials: [], engineerSignature, customerSignature,
  fields: {
    description: "Others", other_description: "Service visit", address_from: "1 Rehearsal Street",
    service_type: "Fiber X", service_activity_status: "Completed", completion_date: day, service_provider_type: "MSP",
    field_engineers_name: "Rehearsal crew", service_provider_name: "Dispatch rehearsal", location_area: "Oriental Mindoro",
    assigned_engineer_name: "Rehearsal engineer", client_name: "Example Visit", client_date_signed: day,
  },
} });
assert(sar.number);
assert.equal(sar.revision, 1);
assert.equal((await get(sarPath)).report.number, sar.number);
const pdf = await request("GET", `${sarPath}/pdf`, 200, { token: dispatch });
assert.equal(pdf.headers.get("content-type"), "application/pdf");
assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
await request("GET", `${sarPath}/pdf`, 401);
await request("GET", `${sarPath}/pdf`, 404, { token: member.token });
console.log("Private field evidence, signed SAR and authorized PDF retrieval passed.");

const outcome = { to: "RESOLVED", accountNumber: "ACC-DISPATCH-REHEARSAL", note: "Service restored" };
const beforeOutcome = await get(`${orderPath}/history`);
await request("POST", `${orderPath}/transitions`, 409, {
  token: dispatch, body: { ...outcome, expectedDispatchId: "00000000-0000-4000-8000-000000000001" },
});
assert.deepEqual(await get(`${orderPath}/history`), beforeOutcome);
assert.equal((await get(`${orderPath}/dispatches`))[0].statusAtEnd, null);
await move({ ...outcome, expectedDispatchId: attempt.id });
assert.equal((await get(orderPath)).status, "RESOLVED");
assert.equal((await get(`${orderPath}/history`)).filter((entry) => entry.fromStatus === "DISPATCHED" &&
  entry.toStatus === "RESOLVED" && entry.note === "Service restored").length, 1);
await checkToday([nextLeader, nextMember], [{ id: attempt.id, statusAtEnd: "RESOLVED" }]);
console.log(`Dispatch and Field rehearsal passed for ${order.joNumber}.`);
