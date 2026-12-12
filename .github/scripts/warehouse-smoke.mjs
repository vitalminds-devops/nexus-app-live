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
const { user: technician } = await staff("TECHNICIAN", "technician");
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
    { materialId: onu.id, serials: [{ serialNo }] },
    { materialId: cable.id, reels: [{ reelNo, meters: 100 }] },
    { materialId: connector.id, quantity: 50 },
  ],
});
await checkBalances(main.id, [1, 100, 50]);
const deliveryPath = `/deliveries/${delivery.id}`;
const document = await readFile(new URL("../../apps/web/e2e/fixtures/sample.pdf", import.meta.url));
const form = new FormData();
form.set("file", new Blob([document], { type: "application/pdf" }), "delivery-receipt.pdf");
const file = await post(`${deliveryPath}/files`, form);
const detail = await get(deliveryPath, viewer);
assert.deepEqual(detail.files.map(({ id }) => id), [file.id]);
assert.deepEqual(detail.movements.map(({ quantity }) => quantity).sort((a, b) => a - b), [1, 50, 100]);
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
    { materialId: onu.id, serialNos: [serialNo] },
    { materialId: cable.id, reelNos: [reelNo] },
    { materialId: connector.id, quantity: 20 },
  ],
});
await request("POST", "/transfers", 409, {
  token: inventory, body: { ...transfer, items: [{ materialId: connector.id, quantity: 31 }] },
});
await checkBalances(main.id, [0, 0, 30]);
await checkBalances(van.id, [1, 100, 20]);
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
const move = (body) => request("POST", `${orderPath}/transitions`, 200, { token: dispatch, body });
await move({ to: "DISPATCHED", crewId: crew.id });
await move({ to: "RESOLVED", accountNumber: "ACC-PHASE4" });
const usagePath = `${orderPath}/usage`;
const usage = await post(usagePath, {
  items: [
    { materialId: onu.id, serialId: serial.id },
    { materialId: cable.id, reelId: reel.id, meters: 15 },
    { materialId: connector.id, quantity: 4 },
  ],
}, dispatch);
await checkBalances(van.id, [0, 85, 16]);
const [installed] = await get(serialPath);
assert.equal(installed.id, serial.id);
assert.equal(installed.status, "INSTALLED");
assert.equal(installed.customerId, customer.id);
assert((await get(orderPath, dispatch)).materialsEncodedAt);

const reason = "Rehearsal correction";
await request("POST", `${usagePath}/reverse`, 200, { token: inventory, body: { usageId: usage.id, reason } });
await checkBalances(van.id, [1, 100, 20]);
const [returned] = await get(serialPath);
assert.equal(returned.id, serial.id);
assert.equal(returned.status, "GOOD");
assert.equal(returned.locationId, van.id);
assert.equal(returned.customerId, null);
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
console.log(`Warehouse rehearsal passed for ${order.joNumber}.`);
