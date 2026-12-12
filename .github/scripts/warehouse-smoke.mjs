import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { bootstrap, createStaff, json, request, storage } from "./compose-smoke.mjs";

const root = await bootstrap();
const tenant = await json("POST", "/tenants", 201, {
  token: root, body: { name: "Warehouse rehearsal", slug: "warehouse-rehearsal" },
});
const staff = (role, username) => createStaff(root, role, tenant.id, `phase4-${username}`);
const { token: admin } = await staff("ADMIN", "admin");
const { token: inventory } = await staff("INVENTORY_STAFF", "inventory");
const { token: dispatch } = await staff("DISPATCH", "dispatch");
const { token: field, user: technician } = await staff("TECHNICIAN", "technician");
const { token: viewer } = await staff("VIEWER", "viewer");
const get = (path, token = inventory) => json("GET", path, 200, { token });
const post = (path, body, token = inventory) => json("POST", path, 201, { token, body });

const main = await post("/stock-locations", { name: "Rehearsal warehouse", type: "WAREHOUSE" });
const van = await post("/stock-locations", { name: "Rehearsal van", type: "CREW" });
const piece = await post("/units", { name: "pc" });
const meter = await post("/units", { name: "m" });
const onu = await post("/materials", { code: "PHASE4-ONU", description: "ONU", unitId: piece.id, kind: "SERIALIZED" });
const cable = await post("/materials", { code: "PHASE4-CABLE", description: "Drop cable", unitId: meter.id, kind: "REEL" });
const connector = await post("/materials", { code: "PHASE4-CONNECTOR", description: "Connector", unitId: piece.id, kind: "BULK" });
const materials = [onu, cable, connector];
const serialNo = "PHASE4-ONU-001";
const replacementNo = "PHASE4-ONU-002";
const reelNo = "PHASE4-REEL-001";
const serialPath = `/serials?serialNo=${serialNo}`;

async function checkBalances(locationId, expected) {
  const balances = await get(`/stock/balances?locationId=${locationId}`);
  assert.deepEqual(materials.map(({ id }) => balances.find((row) => row.materialId === id)?.quantity ?? 0), expected);
}

const delivery = await post("/deliveries", {
  locationId: main.id,
  deliveryDate: new Date().toISOString().slice(0, 10),
  items: [
    { materialId: onu.id, serials: [{ serialNo }, { serialNo: replacementNo }] },
    { materialId: cable.id, reels: [{ reelNo, meters: 100 }] },
    { materialId: connector.id, quantity: 50 },
  ],
});
await checkBalances(main.id, [2, 100, 50]);
const deliveryPath = `/deliveries/${delivery.id}`;
const document = await readFile(new URL("../../apps/web/e2e/fixtures/sample.pdf", import.meta.url));
const form = new FormData();
form.set("file", new Blob([document], { type: "application/pdf" }), "delivery-receipt.pdf");
const file = await post(`${deliveryPath}/files`, form);
const detail = await get(deliveryPath, viewer);
assert.deepEqual(detail.files.map(({ id }) => id), [file.id]);
assert.deepEqual(detail.movements.map(({ quantity }) => quantity).sort((a, b) => a - b), [1, 1, 50, 100]);
const filePath = `${deliveryPath}/files/${file.id}`;
const downloaded = await request("GET", filePath, 200, { token: viewer });
assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), document);
await request("GET", filePath, 401);
const anonymous = await fetch(`${storage}/nexus/${tenant.id}/${file.id}`, { signal: AbortSignal.timeout(10_000) });
assert.equal(anonymous.status, 403, "MinIO must deny anonymous access to delivery documents");
console.log(`Warehouse delivery ${delivery.id}, stock balances and private receipt passed.`);

const transfer = { fromLocationId: main.id, toLocationId: van.id, remarks: "Issue stock to the crew" };
await post("/transfers", {
  ...transfer,
  items: [
    { materialId: onu.id, serialNos: [serialNo, replacementNo] },
    { materialId: cable.id, reelNos: [reelNo] },
    { materialId: connector.id, quantity: 20 },
  ],
});
await request("POST", "/transfers", 409, {
  token: inventory, body: { ...transfer, items: [{ materialId: connector.id, quantity: 31 }] },
});
await checkBalances(main.id, [0, 0, 30]);
await checkBalances(van.id, [2, 100, 20]);
const [serial] = await get(serialPath);
assert.equal(serial.serialNo, serialNo);
assert.equal(serial.locationId, van.id);
const [reel] = await get(`/reels?locationId=${van.id}&materialId=${cable.id}`);
assert.equal(reel.reelNo, reelNo);
assert.equal(reel.remainingMeters, 100);
console.log("Crew transfer and rejection of an overdraft passed.");

const crew = await post("/crews", {
  name: "Rehearsal crew", leaderId: technician.id, memberIds: [technician.id], stockLocationId: van.id,
}, dispatch);
const customer = await post("/customers", { firstName: "Example", lastName: "Warehouse" }, admin);
const order = await post("/job-orders", { type: "REPAIR", customerId: customer.id }, dispatch);
const orderPath = `/job-orders/${order.id}`;
const move = (body) => json("POST", `${orderPath}/transitions`, 200, { token: dispatch, body });
const dispatched = await move({ to: "DISPATCHED", crewId: crew.id });
await move({ to: "RESOLVED", accountNumber: "ACC-PHASE4", expectedDispatchId: dispatched.openDispatchId });
const usagePath = `${orderPath}/usage`;
const usage = await post(usagePath, {
  items: [
    { materialId: onu.id, serialId: serial.id },
    { materialId: cable.id, reelId: reel.id, meters: 15 },
    { materialId: connector.id, quantity: 4 },
  ],
}, dispatch);
await checkBalances(van.id, [1, 85, 16]);
const [installed] = await get(serialPath);
assert.equal(installed.id, serial.id);
assert.equal(installed.status, "INSTALLED");
assert.equal(installed.customerId, customer.id);
assert.equal(installed.jobOrderId, order.id);
assert((await get(orderPath, dispatch)).materialsEncodedAt);

const replacementPath = `/serials?serialNo=${replacementNo}`;
const [replacement] = await get(replacementPath);
const swap = await post("/job-orders", { type: "REPAIR", customerId: customer.id }, dispatch);
const swapPath = `/job-orders/${swap.id}/usage`;
const swapDispatch = await json("POST", `/job-orders/${swap.id}/transitions`, 200, { token: dispatch, body: { to: "DISPATCHED", crewId: crew.id } });
await request("POST", `/job-orders/${swap.id}/transitions`, 200, { token: dispatch, body: { to: "RESOLVED", accountNumber: "ACC-PHASE4", expectedDispatchId: swapDispatch.openDispatchId } });
const replacementUsage = await post(swapPath, {
  items: [{ materialId: onu.id, serialId: replacement.id, oldSerialId: serial.id }],
}, dispatch);
await checkBalances(van.id, [0, 85, 16]);
const [defective] = await get(serialPath);
assert.deepEqual([defective.status, defective.locationId, defective.customerId, defective.jobOrderId], ["DEFECTIVE", van.id, null, null]);

const reason = "Rehearsal correction";
await request("POST", `${swapPath}/reverse`, 200, { token: inventory, body: { usageId: replacementUsage.id, reason } });
const [restored] = await get(serialPath);
assert.deepEqual([restored.status, restored.locationId, restored.customerId, restored.jobOrderId], ["INSTALLED", null, customer.id, order.id]);
const [stocked] = await get(replacementPath);
assert.deepEqual([stocked.status, stocked.locationId, stocked.customerId, stocked.jobOrderId], ["GOOD", van.id, null, null]);
await checkBalances(van.id, [1, 85, 16]);
const swapMovements = await get(`/stock/movements?sourceId=${replacementUsage.id}`);
assert.deepEqual(swapMovements.map(({ type, serialId, quantity }) => [type, serialId, quantity]), [
  ["USAGE_REVERSAL", serial.id, 0],
  ["USAGE_REVERSAL", replacement.id, 1],
  ["PULL_OUT", serial.id, 0],
  ["USAGE", replacement.id, -1],
]);

await request("POST", `${usagePath}/reverse`, 200, { token: inventory, body: { usageId: usage.id, reason } });
await checkBalances(van.id, [2, 100, 20]);
const [returned] = await get(serialPath);
assert.equal(returned.id, serial.id);
assert.equal(returned.status, "GOOD");
assert.equal(returned.locationId, van.id);
assert.equal(returned.customerId, null);
assert.equal(returned.jobOrderId, null);
const [restoredReel] = await get(`/reels?locationId=${van.id}&materialId=${cable.id}`);
assert.equal(restoredReel.remainingMeters, 100);
assert.equal((await get(orderPath, dispatch)).materialsEncodedAt, null);
const [reversed] = await get(usagePath, dispatch);
assert.equal(reversed.id, usage.id);
assert.equal(reversed.reversalReason, reason);
assert(reversed.reversedAt);
const movements = await get(`/stock/movements?sourceId=${usage.id}`);
assert.equal(movements.length, 6);
assert.deepEqual(movements.filter(({ type }) => type === "USAGE_REVERSAL").map(({ quantity }) => quantity).sort((a, b) => a - b), [1, 4, 15]);
console.log(`Swap and original installation reversals passed for ${order.joNumber}.`);

const tool = await post("/tools", { name: "Rehearsal cleaver", totalQty: 1, availableQty: 1 });
const declarationForm = new FormData();
declarationForm.set("category", "OSP");
declarationForm.set("items", JSON.stringify([{ toolId: tool.id, good: 1 }]));
await request("POST", "/tool-declarations", 400, { token: field, body: declarationForm });
assert.deepEqual(await get("/tool-declarations"), []);
declarationForm.set("files", new Blob([document], { type: "application/pdf" }), "tool-evidence.pdf");
const declaration = await post("/tool-declarations", declarationForm, field);
assert.deepEqual((await get("/tool-declarations")).map(({ id }) => id), [declaration.id]);
const declarationPath = `/tool-declarations/${declaration.id}`;
const saved = await get(declarationPath);
assert.equal(saved.files.length, 1);
const [evidence] = saved.files;
assert.equal(evidence.kind, "DECLARATION_EVIDENCE");
const evidencePath = `${declarationPath}/files/${evidence.id}`;
const evidenceResponse = await request("GET", evidencePath, 200, { token: inventory });
assert.deepEqual(Buffer.from(await evidenceResponse.arrayBuffer()), document);
await request("GET", evidencePath, 401);
const publicEvidence = await fetch(`${storage}/nexus/${tenant.id}/${evidence.id}`, { signal: AbortSignal.timeout(10_000) });
assert.equal(publicEvidence.status, 403, "MinIO must deny anonymous access to declaration evidence");
console.log(`Warehouse rehearsal passed with declaration ${declaration.id} and private mandatory evidence.`);
