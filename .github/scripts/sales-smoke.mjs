import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { bootstrap, createStaff, json, request, storage } from "./compose-smoke.mjs";

const root = await bootstrap();
const tenant = await json("POST", "/tenants", 201, {
  token: root,
  body: { name: "Sales rehearsal", slug: "sales-rehearsal" },
});
const provinceCode = "1705200000";
const cityCode = "1705205000";
await request("PATCH", `/tenants/${tenant.id}`, 200, {
  token: root,
  body: { timezone: "Asia/Manila", serviceArea: [provinceCode] },
});
const staff = (role, username) => createStaff(root, role, tenant.id, username);
const { token: admin } = await staff("ADMIN", "sales-admin");
const { token: agent, user: salesAgent } = await staff("SALES_AGENT", "sales-agent");
const { token: support } = await staff("SALES_SUPPORT", "sales-support");
const { token: cx } = await staff("BC_OFFICER", "sales-cx");
const { token: dispatch } = await staff("DISPATCH", "sales-dispatch");
const { user: leader } = await staff("TECHNICIAN", "sales-leader");
const { user: member } = await staff("TECHNICIAN", "sales-member");
function post(path, token, body) {
  return json("POST", path, 201, { token, body });
}

const otherTenant = await post("/tenants", root, { name: "Sales isolation", slug: "sales-isolation" });
const { token: outsider } = await createStaff(root, "ADMIN", otherTenant.id, "sales-outsider");
const plan = await post("/plans", admin, { family: "Fiber", name: "Rehearsal Fiber", requiredKycKinds: ["ID_FRONT"] });
const source = await post("/sales-sources", admin, { name: "Rehearsal referral", roles: ["SALES_AGENT"] });
const team = await post("/sales-teams", admin, { name: "Rehearsal Sales" });
await request("PATCH", `/users/${salesAgent.id}`, 200, { token: admin, body: { salesTeamId: team.id } });
const isp = await post("/isp-providers", admin, { name: "Rehearsal ISP" });
const externalAgent = await post("/external-agents", admin, { firstName: "Example", lastName: "Agent", salesTeamId: team.id });
assert.deepEqual((await json("GET", "/plans", 200, { token: agent })).map(({ id, requiredKycKinds }) => ({ id, requiredKycKinds })), [
  { id: plan.id, requiredKycKinds: ["ID_FRONT"] },
]);
assert.deepEqual((await json("GET", "/sales-sources", 200, { token: agent })).map(({ id }) => id), [source.id]);
assert.equal((await json("GET", `/users/${salesAgent.id}`, 200, { token: admin })).salesTeamId, team.id);
assert.equal((await json("GET", "/external-agents", 200, { token: agent }))[0].salesTeamId, team.id);

const customer = await post("/customers", agent, {
  firstName: "Example", lastName: "Prospect", provinceCode, cityCode, barangayCode: "1705205001", street: "1 Prospect Street",
});
const quickAdd = {
  submissionId: randomUUID(),
  customer: { firstName: "Original", lastName: "QuickAddRehearsal" },
  lead: { status: "LEAD" },
};
const firstQuickAdd = await post("/leads/prospect", agent, quickAdd);
assert.equal((await post("/leads/prospect", agent, quickAdd)).id, firstQuickAdd.id);
const mismatch = await json("POST", "/leads/prospect", 409, {
  token: agent, body: { ...quickAdd, customer: { ...quickAdd.customer, firstName: "Changed" } },
});
assert.equal(mismatch.code, "PROSPECT_SUBMISSION_COMMITTED");
assert.equal((await json("GET", `/leads/prospect/${quickAdd.submissionId}`, 200, { token: agent })).id, firstQuickAdd.id);
assert.deepEqual((await json("GET", "/customers?q=QuickAddRehearsal", 200, { token: agent }))
  .map(({ id, firstName, createdById }) => [id, firstName, createdById]), [[firstQuickAdd.customerId, "Original", salesAgent.id]]);
assert.deepEqual((await json("GET", `/leads?customerId=${firstQuickAdd.customerId}`, 200, { token: agent }))
  .map(({ id, agentId, prospectSubmissionId }) => [id, agentId, prospectSubmissionId]), [[firstQuickAdd.id, salesAgent.id, quickAdd.submissionId]]);
const customerPath = `/customers/${customer.id}`;
const lead = await post("/leads", agent, {
  customerId: customer.id, status: "OPPORTUNITY", existingIspId: isp.id, externalAgentId: externalAgent.id,
});
const leadPath = `/leads/${lead.id}`;
const savedLead = await json("GET", leadPath, 200, { token: agent });
assert.equal(savedLead.existingIspId, isp.id);
assert.equal(savedLead.externalAgentId, externalAgent.id);
const closeDeal = `${leadPath}/close-deal`;
const address = {
  serviceProvinceCode: provinceCode, serviceCityCode: cityCode, serviceBarangayCode: "1705205002", serviceStreet: "9 Installation Street",
};
const deal = {
  planId: plan.id, salesSourceId: source.id, installationType: "New installation", closedDealAt: new Date().toISOString(), ...address,
};

async function queue(status, expectedIds, token = support) {
  const rows = await json("GET", `/job-orders?status=${status}`, 200, { token });
  assert.deepEqual(rows.map(({ id }) => id), expectedIds, `Unexpected rows in ${status}`);
  const counts = await json("GET", "/job-orders/counts", 200, { token });
  assert.equal(counts[status] ?? 0, expectedIds.length, `Unexpected count for ${status}`);
  return rows;
}

const blocked = await json("POST", closeDeal, 400, { token: agent, body: deal });
assert.equal(blocked.message, "Missing KYC files: ID_FRONT");
assert.equal((await json("GET", leadPath, 200, { token: agent })).jobOrder, null);
await queue("FOR_VERIFICATION", []);

const sample = await readFile(new URL("../../apps/web/e2e/fixtures/sample.pdf", import.meta.url));
const upload = new FormData();
upload.set("kind", "ID_FRONT");
upload.set("file", new Blob([sample], { type: "application/pdf" }), "sample.pdf");
const file = await post(`${customerPath}/kyc-files`, agent, upload);
const filePath = `${customerPath}/kyc-files/${file.id}`;
const downloaded = await request("GET", filePath, 200, { token: agent });
assert.equal(downloaded.headers.get("content-type"), "application/pdf");
assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), sample);
await request("GET", filePath, 401);
await request("GET", filePath, 404, { token: outsider });
const anonymous = await fetch(`${storage}/nexus/${tenant.id}/${file.id}`, { signal: AbortSignal.timeout(10_000) });
assert.equal(anonymous.status, 403, "MinIO must deny anonymous access to KYC");

const { jobOrder } = await json("POST", closeDeal, 200, { token: agent, body: deal });
await request("POST", closeDeal, 409, { token: agent, body: deal });
const closedLead = await json("GET", leadPath, 200, { token: support });
assert.equal(closedLead.jobOrderId, jobOrder.id);
assert.equal(closedLead.agentId, salesAgent.id);
assert.equal(closedLead.externalAgentId, externalAgent.id);
const orders = await json("GET", `/job-orders?customerId=${customer.id}`, 200, { token: support });
assert.deepEqual(orders.map(({ id }) => id), [jobOrder.id]);
const [verified] = await queue("FOR_VERIFICATION", [jobOrder.id]);
assert.equal(verified.agentId, closedLead.agentId);
assert.equal(verified.externalAgentId, closedLead.externalAgentId);
for (const [key, value] of Object.entries(address)) assert.equal(verified[key], value);
assert.equal((await json("GET", customerPath, 200, { token: support })).street, "1 Prospect Street");
console.log("Sales catalogue, lead attribution, private KYC and exactly one Verification order passed.");

const orderPath = `/job-orders/${jobOrder.id}`;
const move = (token, to, body = {}) => json("POST", `${orderPath}/transitions`, 200, { token, body: { ...body, to } });
await request("POST", `${orderPath}/transitions`, 403, { token: cx, body: { to: "FOR_VALIDATION" } });
await request("POST", `${orderPath}/hold`, 403, { token: cx, body: { holdReason: "FOR_COMPLIANCE" } });
await request("POST", `${orderPath}/hold`, 200, { token: support, body: { holdReason: "FOR_COMPLIANCE" } });
assert.equal((await queue("FOR_VERIFICATION", [jobOrder.id]))[0].holdReason, "FOR_COMPLIANCE");
await move(support, "FOR_VALIDATION");
await queue("FOR_VERIFICATION", []);
assert.equal((await queue("FOR_VALIDATION", [jobOrder.id]))[0].holdReason, null);
await move(support, "FOR_CONFIRMATION");
await queue("FOR_VALIDATION", []);
await request("POST", `${orderPath}/hold`, 200, { token: cx, body: { holdReason: "FOR_CALLBACK" } });
assert.equal((await queue("FOR_CONFIRMATION", [jobOrder.id], cx))[0].holdReason, "FOR_CALLBACK");
const installationSchedule = new Date(Date.now() + 3600_000).toISOString();
await move(cx, "FOR_DISPATCH", { installationSchedule });
await queue("FOR_CONFIRMATION", [], cx);
const [waiting] = await queue("FOR_DISPATCH", [jobOrder.id], dispatch);
assert.equal(waiting.holdReason, null);
assert.equal(waiting.installationSchedule, installationSchedule);
console.log("Verification, OMD, CX and Dispatch queue counts, permissions and holds passed.");

const terms = { creditLimit: "25000.00", paymentTerms: "Net 30", taxId: "123-456-789" };
await request("PATCH", customerPath, 200, { token: support, body: terms });
const crew = await post("/crews", dispatch, { name: "Rehearsal crew", leaderId: leader.id, memberIds: [member.id] });
const dispatched = await move(dispatch, "DISPATCHED", { crewId: crew.id });
const completedAt = new Date(Date.parse(dispatched.dispatchedAt) + 60_000).toISOString();
const activatedAt = new Date(Date.parse(completedAt) + 60_000).toISOString();
const accountNumber = "ACC-REHEARSAL-001";
await move(dispatch, "ACTIVATED", {
  expectedDispatchId: dispatched.openDispatchId,
  completedAt, activatedAt, accountNumber, orderNumber: "ORDER-REHEARSAL-001",
  napCode: "NAP-REHEARSAL", napPortNumber: 2, modemSerialNumber: "MODEM-REHEARSAL",
  bundleBoxSerialNumber: "BOX-REHEARSAL", convergeJoNumber: "CV-REHEARSAL",
});
await queue("ACTIVATED", [jobOrder.id], dispatch);
const activatedCustomer = await json("GET", customerPath, 200, { token: support });
assert.equal(activatedCustomer.status, "ACTIVE");
assert.equal(activatedCustomer.accountNumber, accountNumber);
assert.equal(Number(activatedCustomer.creditLimit), Number(terms.creditLimit));
assert.equal(activatedCustomer.paymentTerms, terms.paymentTerms);
assert.equal(activatedCustomer.taxId, terms.taxId);
console.log(`Sales rehearsal passed for ${jobOrder.joNumber}. The activated customer's account number and terms persisted.`);
