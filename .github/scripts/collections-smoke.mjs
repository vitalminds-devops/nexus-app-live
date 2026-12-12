import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { bootstrap, createStaff, json, request, storage } from "./compose-smoke.mjs";

const root = await bootstrap();
const tenant = await json("POST", "/tenants", 201, {
  token: root, body: { name: "Collections rehearsal", slug: "collections-rehearsal" },
});
const provinceCode = "1705200000";
await request("PATCH", `/tenants/${tenant.id}`, 200, {
  token: root, body: { timezone: "Asia/Manila", serviceArea: [provinceCode] },
});
const { token: bc, user: verifier } = await createStaff(root, "BC_OFFICER", tenant.id, "phase6-verifier");
const { token: admin, user: approver } = await createStaff(root, "ADMIN", tenant.id, "phase6-approver");
assert.notEqual(verifier.id, approver.id);

const get = (path) => json("GET", path, 200, { token: bc });
const option = (kind, name, fields = {}) => json("POST", "/log-options", 201, {
  token: admin, body: { kind, name, ...fields },
});
const cash = await option("PAYMENT_TYPE", "Cash");
const check = await option("PAYMENT_TYPE", "Check", { requiresBank: true });
const bank = await option("BANK", "Rehearsal Bank");
const code = await option("IBAS_CODE", "P6");
const options = await get("/payments/options");
assert.deepEqual(options.map(({ id }) => id).sort(), [cash.id, check.id, bank.id, code.id].sort());
assert.equal(options.find(({ id }) => id === check.id).requiresBank, true);
const customer = await json("POST", "/customers", 201, {
  token: admin, body: {
    firstName: "Example", lastName: "Subscriber", status: "ACTIVE", provinceCode,
    cityCode: "1705205000", barangayCode: "1705205001", street: "1 Rehearsal Street",
  },
});

const date = "2026-11-20";
const dayUrl = `/collection-days/${date}`;
const receipt = "PHASE6-OR";
const paymentInput = {
  customerId: customer.id, collectedAt: `${date}T02:00:00Z`, orNumber: receipt, amount: "1120.00",
  ewtRate: 2, paymentTypeId: check.id, bankId: bank.id, ibasCodeId: code.id,
};
const payment = await json("POST", "/payments", 201, {
  token: bc, body: paymentInput,
});
assert.equal(payment.collectorId, verifier.id);
assert.equal(Number(payment.netAmount), 1100);

const csv = `AcctNo,Receipt No,Cash,SUBSCRIBERNAME\n1001,${receipt},1100.00,Example Subscriber\n`;
const pdf = await readFile(new URL("../../apps/web/e2e/fixtures/sample.pdf", import.meta.url));
function multipart(bytes, type, name) {
  const form = new FormData();
  form.set("file", new Blob([bytes], { type }), name);
  return form;
}
function ibasUpload(bytes) {
  const form = multipart(bytes, "text/csv", "trail.csv");
  form.set("collectedOn", date);
  return form;
}
const evidenceUpload = () => multipart(pdf, "application/pdf", "evidence.pdf");

const first = await json("POST", "/ibas-imports", 201, { token: bc, body: ibasUpload(csv) });
const retry = await json("POST", "/ibas-imports", 201, { token: bc, body: ibasUpload(csv) });
assert.deepEqual([first.rowCount, first.skippedCount, retry.rowCount, retry.skippedCount], [1, 0, 0, 1]);
assert.notEqual(first.fileId, retry.fileId);

async function snapshot() {
  return {
    day: await get(dayUrl),
    payments: await get("/payments"),
    imports: await get("/ibas-imports"),
    rows: await get(`/ibas-rows?collectedOn=${date}`),
  };
}
const imported = await snapshot();
assert.deepEqual(imported.payments.map(({ id, orNumber, netAmount }) => [id, orNumber, Number(netAmount)]), [[payment.id, receipt, 1100]]);
assert.deepEqual(imported.imports.map(({ id }) => id).sort(), [first.id, retry.id].sort());
assert.deepEqual(imported.rows.map(({ receiptNumber, amount }) => [receiptNumber, Number(amount)]), [[receipt, 1100]]);
console.log("Payment and IBAS import persisted with one receipt after a duplicate upload.");

const notes = "Matched to synthetic evidence";
await request("PUT", dayUrl, 200, { token: bc, body: { manualTotal: "1100.00", notes } });
const file = await json("POST", `${dayUrl}/files`, 201, { token: bc, body: evidenceUpload() });
const saved = await get(dayUrl);
assert.deepEqual([saved.systemTotal, saved.ibasTotal, saved.summary.manualTotal].map(Number), [1100, 1100, 1100]);
assert.equal(saved.matchesSystem, true);
assert.equal(saved.matchesIbas, true);
assert.deepEqual(saved.files.map(({ id }) => id), [file.id]);
await request("POST", `${dayUrl}/verify`, 200, { token: bc });
await request("POST", `${dayUrl}/approve`, 403, { token: bc });
await request("POST", `${dayUrl}/approve`, 200, { token: admin });
const approved = await snapshot();
assert.equal(approved.day.summary.verifiedById, verifier.id);
assert.equal(approved.day.summary.approvedById, approver.id);
assert.ok(approved.day.summary.verifiedAt);
assert.ok(approved.day.summary.approvedAt);
assert.equal(approved.day.summary.notes, notes);
assert.equal(approved.day.summary.manualTotal, saved.summary.manualTotal);
assert.equal(approved.day.systemTotal, saved.systemTotal);
assert.equal(approved.day.ibasTotal, saved.ibasTotal);
assert.deepEqual(approved.day.files, saved.files);

const sourceUrl = `/ibas-imports/${first.id}/file`;
const evidenceUrl = `${dayUrl}/files/${file.id}`;
async function checkDownload(path, type, bytes) {
  const response = await request("GET", path, 200, { token: admin });
  assert.match(response.headers.get("content-type"), type);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
}
for (const [path, id, type, bytes] of [
  [sourceUrl, first.fileId, /^text\/csv/, Buffer.from(csv)],
  [evidenceUrl, file.id, /^application\/pdf/, pdf],
]) {
  await checkDownload(path, type, bytes);
  await request("GET", path, 401);
  const anonymous = await fetch(`${storage}/nexus/${tenant.id}/${id}`, { signal: AbortSignal.timeout(10_000) });
  assert.equal(anonymous.status, 403, "MinIO must deny anonymous downloads");
}

function objectIds() {
  const listing = execFileSync("docker", [
    "compose", "run", "--rm", "--no-deps", "-T", "--entrypoint", "sh", "minio-init", "-ec",
    'mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null; mc ls --recursive --json "local/nexus/$1/"',
    "sh", tenant.id,
  ], { encoding: "utf8", timeout: 30_000 });
  return listing.trim().split("\n").map((line) => {
    const object = JSON.parse(line);
    assert.equal(object.status, "success");
    return object.key;
  }).sort();
}

const objects = objectIds();
assert.deepEqual(objects, [first.fileId, retry.fileId, file.id].sort());
const nextDay = "2026-11-21";
const nextDayUrl = `/collection-days/${nextDay}`;
const nextPayment = await json("POST", "/payments", 201, {
  token: bc, body: { ...paymentInput, orNumber: "PHASE6-SECOND-OR", collectedAt: `${nextDay}T02:00:00Z` },
});
const nextBefore = await get(nextDayUrl);
const paymentsBefore = await get("/payments");
assert.equal(Number(nextBefore.systemTotal), 1100);
await request("POST", "/payments", 409, { token: bc, body: { ...paymentInput, orNumber: "PHASE6-REFUSED-OR" } });
await request("PATCH", `/payments/${payment.id}`, 409, { token: bc, body: { amount: "2240.00" } });
await request("PATCH", `/payments/${payment.id}`, 409, { token: bc, body: { collectedAt: `${nextDay}T02:00:00Z` } });
await request("PATCH", `/payments/${nextPayment.id}`, 409, { token: bc, body: { collectedAt: paymentInput.collectedAt } });
await request("DELETE", `/payments/${payment.id}`, 409, { token: admin });
await request("POST", `${dayUrl}/files`, 409, { token: bc, body: evidenceUpload() });
await request("DELETE", evidenceUrl, 409, { token: bc });
await request("POST", "/ibas-imports", 409, { token: bc, body: ibasUpload(csv.replace(receipt, "PHASE6-REFUSED")) });
const after = await snapshot();
assert.deepEqual(after.payments, paymentsBefore);
assert.deepEqual({ ...after, payments: after.payments.filter(({ id }) => id !== nextPayment.id) }, approved);
assert.deepEqual(await get(nextDayUrl), nextBefore);
assert.deepEqual(objectIds(), objects);
await checkDownload(sourceUrl, /^text\/csv/, Buffer.from(csv));
await checkDownload(evidenceUrl, /^application\/pdf/, pdf);
console.log("Distinct sign-off, private downloads and unchanged approved-day records and objects passed.");
