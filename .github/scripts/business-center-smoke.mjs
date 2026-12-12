import assert from "node:assert/strict";
import { bootstrap, createStaff, json, request } from "./compose-smoke.mjs";

const root = await bootstrap();
const tenant = await json("POST", "/tenants", 201, {
  token: root, body: { name: "Business Center rehearsal", slug: "business-center-rehearsal" },
});
const provinceCode = "1705200000";
await request("PATCH", `/tenants/${tenant.id}`, 200, {
  token: root, body: { timezone: "Asia/Manila", serviceArea: [provinceCode] },
});

const staff = (role, username) => createStaff(root, role, tenant.id, `phase5-${username}`);
const { token: admin } = await staff("ADMIN", "admin");
const { token: bc, user: officer } = await staff("BC_OFFICER", "officer");
const { token: inventory } = await staff("INVENTORY_STAFF", "inventory");
const { token: dispatch } = await staff("DISPATCH", "dispatch");
const { user: technician } = await staff("TECHNICIAN", "technician");
const get = (token, path) => json("GET", path, 200, { token });
const post = (token, path, body) => json("POST", path, 201, { token, body });
const patch = (token, path, body) => json("PATCH", path, 200, { token, body });

const makeCustomer = (lastName) => post(admin, "/customers", {
  firstName: "Example", lastName, provinceCode, cityCode: "1705205000", barangayCode: "1705205001",
  street: "1 Rehearsal Street",
});
const subscriber = await makeCustomer("Recovery");
const unit = await post(inventory, "/units", { name: "pc" });
const material = await post(inventory, "/materials", {
  code: "PHASE5-ONU", description: "Rehearsal ONU", kind: "SERIALIZED", unitId: unit.id,
});
const receiving = await post(inventory, "/stock-locations", { name: "Rehearsal warehouse", type: "WAREHOUSE" });
const crewLocation = await post(inventory, "/stock-locations", { name: "Rehearsal crew", type: "CREW" });
const crew = await post(dispatch, "/crews", {
  name: "Rehearsal crew", leaderId: technician.id, memberIds: [technician.id], stockLocationId: crewLocation.id,
});

const now = new Date().toISOString();
const serialNo = "PHASE5-ONU-001";
const serialPath = `/serials?serialNo=${serialNo}`;
await post(inventory, "/deliveries", {
  locationId: receiving.id, deliveryDate: now.slice(0, 10), items: [{ materialId: material.id, serials: [{ serialNo }] }],
});
const [serial] = await get(inventory, serialPath);
assert.equal(serial.serialNo, serialNo);
await post(inventory, "/transfers", {
  fromLocationId: receiving.id, toLocationId: crewLocation.id, remarks: "Issue rehearsal ONU",
  items: [{ materialId: material.id, serialIds: [serial.id] }],
});
const installation = await post(dispatch, "/job-orders", { type: "REPAIR", customerId: subscriber.id });
const transitions = `/job-orders/${installation.id}/transitions`;
const dispatched = await json("POST", transitions, 200, { token: dispatch, body: { to: "DISPATCHED", crewId: crew.id } });
await request("POST", transitions, 200, { token: dispatch, body: { to: "RESOLVED", accountNumber: "ACC-PHASE5", expectedDispatchId: dispatched.openDispatchId } });
await post(dispatch, `/job-orders/${installation.id}/usage`, { items: [{ materialId: material.id, serialId: serial.id }] });
const [installed] = await get(inventory, serialPath);
assert.equal(installed.id, serial.id);
assert.equal(installed.status, "INSTALLED");
assert.equal(installed.customerId, subscriber.id);
await patch(admin, `/customers/${subscriber.id}`, { status: "TERMINATED" });

const recoveries = "/terminated-subscriber-recoveries";
const receivingOptions = await get(bc, `${recoveries}/locations`);
assert.deepEqual(receivingOptions.find((location) => location.id === receiving.id), { id: receiving.id, name: receiving.name });
assert.deepEqual(await json("POST", `${recoveries}/serial-lookup`, 200, {
  token: bc, body: { customerId: subscriber.id, serialNo },
}), [{ id: serial.id, serialNo, materialCode: material.code }]);
await request("GET", serialPath, 403, { token: bc });
const recovery = await post(bc, recoveries, {
  customerId: subscriber.id, serialId: serial.id, locationId: receiving.id, pulledOutAt: now,
});
const [saved] = await get(bc, recoveries);
assert.equal(saved.id, recovery.id);
assert.equal(saved.customer.id, subscriber.id);
assert.equal(saved.serial.serialNo, serialNo);
assert.equal(saved.locationId, receiving.id);
assert.equal(saved.location.name, receiving.name);
assert.equal(saved.createdById, officer.id);
const [returned] = await get(inventory, serialPath);
assert.equal(returned.id, serial.id);
assert.equal(returned.status, "TERMINATED");
assert.equal(returned.locationId, receiving.id);
assert.equal(returned.customerId, null);
const moves = await get(inventory, `/stock/movements?sourceId=${recovery.id}`);
assert.equal(moves.length, 1);
assert.equal(moves[0].type, "TERMINATION");
assert.equal(moves[0].serialId, serial.id);
assert.equal(moves[0].locationId, receiving.id);
assert.equal(moves[0].quantity, 0);
console.log(`BC recovery ${recovery.id} and Inventory Staff stock readback passed.`);

const inboundCustomer = await makeCustomer("Inbound");
const ticket = await post(admin, "/log-options", { kind: "ACTION", name: "Ticket Creation", forcesJobOrder: true });
const channel = await post(admin, "/log-options", { kind: "CHANNEL", name: "Inbound Call" });
const concern = await post(admin, "/log-options", { kind: "CONCERN", name: "No Connection", technicalActionIds: [ticket.id] });
const log = await post(bc, "/communication-logs", {
  customerId: inboundCustomer.id, channelId: channel.id, concernId: concern.id, actionId: ticket.id,
  serviceType: "TECHNICAL", status: "FOR_JO", startedAt: now, jobOrder: { type: "REPAIR" },
});
assert(log.jobOrderId);
const [savedLog] = await get(bc, `/communication-logs?customerId=${inboundCustomer.id}`);
assert.equal(savedLog.id, log.id);
assert.equal(savedLog.status, "FOR_JO");
assert.equal(savedLog.jobOrder.id, log.jobOrderId);
const linked = await get(dispatch, `/job-orders/${log.jobOrderId}`);
assert.equal(linked.id, log.jobOrderId);
assert.equal(linked.customerId, inboundCustomer.id);
assert.equal(linked.type, "REPAIR");
assert.equal(linked.status, "FOR_DISPATCH");
console.log(`Inbound log ${log.id} linked to Dispatch job order ${linked.joNumber}.`);

const callbackCustomer = await makeCustomer("Callback");
const reset = await post(admin, "/log-options", { kind: "ACTION", name: "Hard Reset" });
await patch(admin, `/log-options/${concern.id}`, { technicalActionIds: [reset.id, ticket.id] });
const callback = await post(bc, "/communication-logs", {
  customerId: callbackCustomer.id, channelId: channel.id, concernId: concern.id, actionId: reset.id,
  serviceType: "TECHNICAL", status: "CALLBACK", startedAt: now, remarks: "Awaiting callback",
});
assert.equal(callback.jobOrderId, null);
const callbackPath = `/communication-logs/${callback.id}`;
const conversion = { status: "FOR_JO", jobOrder: { type: "VISIT" } };
const converted = await patch(bc, callbackPath, conversion);
assert(converted.jobOrderId);
const callbackList = `/communication-logs?customerId=${callbackCustomer.id}`;
const linkedCallback = await get(bc, callbackList);
await request("PATCH", callbackPath, 409, { token: admin, body: { status: "RESOLVED", remarks: "Stale resolution" } });
await request("PATCH", callbackPath, 409, { token: admin, body: conversion });
assert.deepEqual(await get(bc, callbackList), linkedCallback);

await patch(bc, callbackPath, { remarks: "Visit confirmed with customer" });
const [savedCallback] = await get(bc, callbackList);
assert.equal(savedCallback.id, callback.id);
assert.equal(savedCallback.status, "FOR_JO");
assert.equal(savedCallback.remarks, "Visit confirmed with customer");
assert.equal(savedCallback.jobOrder.id, converted.jobOrderId);
const callbackOrders = await get(dispatch, `/job-orders?customerId=${callbackCustomer.id}`);
assert.equal(callbackOrders.length, 1);
const [callbackOrder] = callbackOrders;
assert.equal(callbackOrder.id, converted.jobOrderId);
assert.equal(callbackOrder.customerId, callbackCustomer.id);
assert.equal(callbackOrder.type, "VISIT");
assert.equal(callbackOrder.status, "FOR_DISPATCH");
console.log(`Callback ${callback.id} retained one Dispatch job ${callbackOrder.joNumber} after stale and repeat edits.`);

const area = "Phase 5 rehearsal area";
const outage = await post(bc, "/outages", { type: "REPORTED", area, startedAt: now });
const [open] = await get(bc, "/outages?open=true");
assert.equal(open.id, outage.id);
assert.equal(open.area, area);
assert.equal(open.resolvedAt, null);
const resolvedAt = new Date().toISOString();
await patch(bc, `/outages/${outage.id}`, { resolvedAt });
assert.deepEqual(await get(bc, "/outages?open=true"), []);
const [resolved] = await get(bc, "/outages?open=false");
assert.equal(resolved.id, outage.id);
assert.equal(resolved.resolvedAt, resolvedAt);
console.log(`Outage ${outage.id} recorded and resolved. Business Center and Outages rehearsal passed.`);
