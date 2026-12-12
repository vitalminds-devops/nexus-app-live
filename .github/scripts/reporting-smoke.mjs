import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { bootstrap, createStaff, json, request, storage } from "./compose-smoke.mjs";

const root = await bootstrap();
const post = (token, path, body) => json("POST", path, 201, { token, body });
const get = (token, path) => json("GET", path, 200, { token });
const timezone = "Asia/Manila";
const tenant = await post(root, "/tenants", { name: "Reporting rehearsal", slug: "reporting-rehearsal", timezone });
const other = await post(root, "/tenants", { name: "Reporting isolation", slug: "reporting-isolation", timezone });
const provinceCode = "1705200000";
const cityCode = "1705205000";
const barangayCode = "1705205001";
await request("PATCH", `/tenants/${tenant.id}`, 200, { token: root, body: { serviceArea: [provinceCode] } });
const staff = (role, name) => createStaff(root, role, tenant.id, `phase7-${name}`);
const { token: admin } = await staff("ADMIN", "admin");
const { token: support, user: salesSupport } = await staff("SALES_SUPPORT", "support");
const { token: agent, user: salesAgent } = await staff("SALES_AGENT", "agent");
const { token: dispatch } = await staff("DISPATCH", "dispatch");
const { token: bc } = await staff("BC_OFFICER", "care");
const { user: technician } = await staff("TECHNICIAN", "tech");
const { user: member } = await staff("TECHNICIAN", "member");
const { token: outsider } = await createStaff(root, "ADMIN", other.id, "phase7-outsider");

const plan = await post(admin, "/plans", { family: "Fiber", name: "Rehearsal Fiber", points: 5 });
const source = await post(admin, "/sales-sources", { name: "Rehearsal referral", roles: ["SALES_AGENT", "SALES_SUPPORT"] });
const address = { provinceCode, cityCode, barangayCode, street: "1 Rehearsal Street" };
const serviceAddress = {
  serviceProvinceCode: provinceCode, serviceCityCode: cityCode, serviceBarangayCode: barangayCode, serviceStreet: address.street,
};
const makeCustomer = (token, name) => post(token, "/customers", { firstName: "Sample", lastName: name, ...address });
const customer = await makeCustomer(agent, "Activated");
const peerCustomer = await makeCustomer(support, "Pending");
const manilaDay = (timestamp) => new Date(new Date(timestamp).getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
const closeDay = manilaDay(new Date());
async function closeDeal(token, customerId, minute) {
  const lead = await post(token, "/leads", { customerId, status: "OPPORTUNITY" });
  const { jobOrder } = await json("POST", `/leads/${lead.id}/close-deal`, 200, {
    token, body: {
      planId: plan.id, salesSourceId: source.id, installationType: "New installation",
      closedDealAt: `${closeDay}T00:${minute}:00+08:00`, ...serviceAddress,
    },
  });
  return jobOrder;
}
const own = await closeDeal(agent, customer.id, "00");
const peer = await closeDeal(support, peerCustomer.id, "01");
assert.equal((await get(support, `/job-orders/${peer.id}`)).agentId, salesSupport.id);
const orderPath = `/job-orders/${own.id}`;
const move = (token, to, body = {}) => json("POST", `${orderPath}/transitions`, 200, { token, body: { to, ...body } });
await move(support, "FOR_VALIDATION");
await move(support, "FOR_CONFIRMATION");
await move(bc, "FOR_DISPATCH", { installationSchedule: new Date(Date.now() + 3_600_000).toISOString() });
const crew = await post(dispatch, "/crews", { name: "Rehearsal crew", leaderId: technician.id, memberIds: [member.id] });
const dispatched = await move(dispatch, "DISPATCHED", { crewId: crew.id });
const [attempt] = await get(dispatch, `${orderPath}/dispatches`);
const completion = new Date(Math.max(Date.now(), Date.parse(dispatched.dispatchedAt))).toISOString();
const activated = await move(dispatch, "ACTIVATED", {
  expectedDispatchId: dispatched.openDispatchId,
  completedAt: completion, activatedAt: completion, accountNumber: "REPORT-ACCOUNT", orderNumber: "REPORT-ORDER",
  napCode: "REPORT-NAP", napPortNumber: 1, modemSerialNumber: "REPORT-MODEM", bundleBoxSerialNumber: "REPORT-BOX", convergeJoNumber: "REPORT-CV",
});
await post(dispatch, "/job-orders", { customerId: peerCustomer.id, type: "VISIT" });
const activatedDay = manilaDay(activated.activatedAt);
const salesRange = { from: closeDay, to: activatedDay };
const target = { month: activatedDay.slice(0, 7), planFamily: "Fiber", source: "INTERNAL", target: 10 };
const saved = await post(support, "/activation-targets", target);
await request("PATCH", `/activation-targets/${saved.id}`, 403, { token: support, body: { target: 12 } });
await request("PATCH", `/activation-targets/${saved.id}`, 200, { token: admin, body: { target: 12 } });
await request("PATCH", `/plans/${plan.id}`, 200, { token: admin, body: { points: 7 } });
const [savedTarget] = await get(support, `/activation-targets?year=${target.month.slice(0, 4)}`);
assert.equal(savedTarget.id, saved.id);
assert.equal(savedTarget.target, 12);
assert.equal((await get(admin, "/plans"))[0].points, 7);
const salesPath = `/dashboards/sales?${new URLSearchParams(salesRange)}`;
const sales = await get(admin, salesPath);
const targetRow = { month: target.month, plan_family: "Fiber", source: "INTERNAL", target: 12, activations: 1, variance: -11 };
assert.deepEqual(sales.totals, { closeDeals: 2, activations: 1, points: 7 });
assert.deepEqual(sales.targets, [targetRow]);
const ownSales = await get(agent, salesPath);
assert.deepEqual(ownSales.totals, { closeDeals: 1, activations: 1, points: 7 });
assert.deepEqual(ownSales.byAgent.map(({ agentId }) => agentId), [salesAgent.id]);
assert.deepEqual(ownSales.targets, []);
const dispatchDay = attempt.dispatchDate.slice(0, 10);
const dispatchDashboard = await get(dispatch, `/dashboards/dispatch?from=${dispatchDay}&to=${dispatchDay}`);
assert.deepEqual(dispatchDashboard.backlog, [{ status: "FOR_DISPATCH", count: 1 }]);
assert.deepEqual(dispatchDashboard.perDay, [{ day: dispatchDay, dispatched: 1 }]);
assert.deepEqual(dispatchDashboard.results, [{ result: "ACTIVATED", count: 1 }]);
assert.deepEqual(dispatchDashboard.byCrew, [{ crew: crew.name, dispatched: 1, completed: 1 }]);

const before = "2026-11-30";
const day = "2026-12-01";
const at = "2026-11-30T16:00:00Z";
const option = (kind, name, extra = {}) => post(admin, "/log-options", { kind, name, ...extra });
const channel = await option("CHANNEL", "Call");
const concern = await option("CONCERN", "Billing");
const paymentType = await option("PAYMENT_TYPE", "Check", { requiresBank: true });
const bank = await option("BANK", "Rehearsal bank");
await post(bc, "/communication-logs", {
  customerId: customer.id, channelId: channel.id, concernId: concern.id, serviceType: "AFTER_SALES", status: "FOR_REQUEST", startedAt: at,
});
await post(bc, "/payments", {
  customerId: customer.id, collectedAt: at, orNumber: "REPORT-OR", amount: "1120.00", ewtRate: 2, paymentTypeId: paymentType.id, bankId: bank.id,
});
const bcPath = (date) => `/dashboards/business-center?from=${date}&to=${date}`;
const prior = await get(bc, bcPath(before));
assert.deepEqual(prior.communication.byChannel, []);
assert.deepEqual(prior.collections, []);
const business = await get(bc, bcPath(day));
assert.deepEqual(business.communication.byChannel, [{ channel: "Call", count: 1 }]);
assert.deepEqual(business.collections, [{ day, net: "1100.00" }]);
await request("PUT", "/role-restrictions", 200, {
  token: admin, body: { role: "BC_OFFICER", module: "COLLECTIONS", restricted: true },
});
assert.equal((await get(bc, bcPath(day))).collections, null);
const paymentRange = { from: day, to: day };
await request("POST", "/reports", 403, { token: bc, body: { type: "payments", ...paymentRange } });
console.log("Persisted Manila-day Sales, Dispatch and Business Center totals, target edits and role restrictions passed.");

async function complete({ id, type }) {
  const deadline = Date.now() + 25_000;
  let status = "QUEUED";
  while (Date.now() < deadline) {
    const job = await get(admin, `/reports/${id}`);
    status = job.status;
    assert.notEqual(status, "FAILED", `${type} worker failed: ${job.error}`);
    if (status === "DONE") return job;
    await delay(1000);
  }
  assert.fail(`${type} did not finish before the deadline (last status ${status})`);
}

async function download(job) {
  const file = await request("GET", `/reports/${job.id}/file`, 200, { token: admin });
  assert.equal(file.headers.get("content-type"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  assert.equal(file.headers.get("content-disposition"), `attachment; filename*=UTF-8''${job.type}-${job.params.from}-${job.params.to}.xlsx`);
  assert.equal(file.headers.get("cache-control"), "private, no-store");
  assert.equal(file.headers.get("x-content-type-options"), "nosniff");
  return Buffer.from(await file.arrayBuffer());
}

function readWorkbook(input) {
  // Use ExcelJS from the deployed API image. Only authenticated download bytes go to stdin.
  const read = `
    const { readFileSync } = require("node:fs");
    const ExcelJS = require("exceljs");
    const book = new ExcelJS.Workbook();
    book.xlsx.load(readFileSync(0)).then(() => {
      if (book.worksheets.length !== 1) process.exit(1);
      const [sheet] = book.worksheets;
      const rows = Array.from({ length: sheet.rowCount }, (_, i) =>
        Array.from({ length: sheet.getRow(1).cellCount }, (_, j) => sheet.getCell(i + 1, j + 1).value));
      process.stdout.write(JSON.stringify({ name: sheet.name, rows }));
    }).catch((error) => { console.error(error.message); process.exitCode = 1; });
  `;
  return JSON.parse(execFileSync("docker", ["compose", "exec", "-T", "api", "node", "-e", read], {
    input, encoding: "utf8", timeout: 15_000,
  }));
}

const queued = await Promise.all([
  json("POST", "/reports", 202, { token: admin, body: { type: "sales", ...salesRange } }),
  json("POST", "/reports", 202, { token: admin, body: { type: "activation_targets", ...salesRange } }),
  json("POST", "/reports", 202, { token: admin, body: { type: "payments", ...paymentRange } }),
]);
const [salesJob, targetJob, paymentJob] = await Promise.all(queued.map(complete));
assert.deepEqual([salesJob.rowCount, targetJob.rowCount, paymentJob.rowCount], [2, 1, 1]);
assert(queued.every(({ tenantId }) => tenantId === tenant.id));
const salesBytes = await download(salesJob);
const closeBook = readWorkbook(salesBytes);
assert.equal(closeBook.name, "Close deals");
assert.deepEqual(closeBook.rows[0], ["Closed", "JO number", "Customer", "Plan family", "Plan", "Points", "Sales source", "Agent", "External agent", "Status", "Activated"]);
assert.deepEqual(closeBook.rows.slice(1).map((row) => [row[0], row[1], row[3], row[5], row[6], row[9]]), [
  [`${closeDay} 00:00`, own.joNumber, "Fiber", 7, "Rehearsal referral", "ACTIVATED"],
  [`${closeDay} 00:01`, peer.joNumber, "Fiber", 7, "Rehearsal referral", "FOR_VERIFICATION"],
]);
assert.deepEqual(readWorkbook(await download(targetJob)), {
  name: "Activation targets vs actual",
  rows: [["Month", "Plan family", "Source", "Target", "Activations", "Variance"], [target.month, "Fiber", "INTERNAL", 12, 1, -11]],
});
const payment = readWorkbook(await download(paymentJob));
assert.equal(payment.name, "Payments");
assert.deepEqual(payment.rows[0], ["Collected", "OR number", "Customer", "Account no.", "Payment type", "Bank", "IBAS code", "Amount", "EWT %", "Net", "Collector", "Remarks"]);
assert.deepEqual(payment.rows[1].slice(0, 10), [`${day} 00:00`, "REPORT-OR", "Sample Activated", "REPORT-ACCOUNT", "Check", "Rehearsal bank", null, 1120, 2, 1100]);

const filePath = `/reports/${salesJob.id}/file`;
assert.deepEqual(await download(salesJob), salesBytes);
await request("GET", filePath, 404, { token: support });
await request("GET", filePath, 404, { token: outsider });
await request("GET", filePath, 401);
assert(salesJob.fileId);
const anonymous = await fetch(`${storage}/nexus/${tenant.id}/${salesJob.fileId}`, { signal: AbortSignal.timeout(10_000) });
assert.equal(anonymous.status, 403, "MinIO must deny anonymous access to a generated report");
await anonymous.body?.cancel();
console.log("Three private XLSX exports passed real-worker generation, cell readback and authenticated download checks.");
