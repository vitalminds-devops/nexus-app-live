import { randomUUIDv7 } from 'node:crypto';
import type { LogOptionKind, Prisma } from '../src/generated/prisma/client.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { createUser } from './helpers.js';

const first = new Date('2026-10-31T16:00:00Z');
const before = new Date('2026-10-31T15:59:00Z');
const last = new Date('2026-11-30T15:59:00Z');
const after = new Date('2026-11-30T16:00:00Z');
const mid = new Date('2026-11-10T02:00:00Z');

// Use the same business events in both tenants, with different labels, so a missing tenant filter changes every export.
export async function seedReportWorkbooks(prisma: PrismaService, tenantId: string, adminId: string, agentId: string, tag: string) {
  const stamp = { tenantId, createdById: adminId, updatedById: adminId };
  const agentStamp = { tenantId, createdById: agentId };
  const customer = await prisma.customer.create({
    data: { ...stamp, firstName: tag, lastName: 'Subscriber', status: 'ACTIVE', accountNumber: `${tag}-1001` },
  });
  const customerId = customer.id;
  const fiber = await prisma.plan.create({ data: { ...stamp, family: 'Fiber Export', name: `${tag} Fiber 100`, points: 5 } });
  const fiberPlus = await prisma.plan.create({ data: { ...stamp, family: 'Fiber Export', name: `${tag} Fiber 200`, points: 7 } });
  const radio = await prisma.plan.create({ data: { ...stamp, family: 'Wireless Export', name: `${tag} Wireless`, points: 7 } });
  const source = await prisma.salesSource.create({ data: { ...stamp, name: `${tag} Referral` } });
  const external = await prisma.externalAgent.create({ data: { ...stamp, firstName: tag, lastName: 'Broker' } });
  const order = (number: string, data: Partial<Prisma.JobOrderUncheckedCreateInput>) => prisma.jobOrder.create({
    data: {
      ...stamp, customerId, joNumber: `${tag}-${number}`, type: 'ACTIVATION', source: 'INTERNAL', status: 'FOR_VERIFICATION',
      serviceProvince: 'Palawan', serviceCity: 'Coron', serviceBarangay: 'Town Proper', joAt: before,
      planId: fiber.id, salesSourceId: source.id, externalAgentId: external.id, agentId, ...data,
    },
  });
  const own = await order('OWN', { joAt: first, closedDealAt: first, activatedAt: mid, status: 'ACTIVATED' });
  const peer = await order('PEER', { agentId: adminId, joAt: mid, closedDealAt: mid, activatedAt: last, status: 'ACTIVATED', planId: fiberPlus.id });
  await order('CLOSE-ONLY', { closedDealAt: last });
  await order('ACT-ONLY', {
    agentId: adminId, closedDealAt: before, activatedAt: first, status: 'ACTIVATED', source: 'CONVERGE', planId: radio.id, serviceCity: 'El Nido',
  });
  await order('DEC', { joAt: after, closedDealAt: after, activatedAt: after, status: 'ACTIVATED' });
  await order('OCT', { closedDealAt: before });
  await order('CANCELLED', { status: 'CANCELLED', activatedAt: mid });
  await order('DELETED', { joAt: mid, closedDealAt: mid, activatedAt: mid, status: 'ACTIVATED', deletedAt: mid });
  await prisma.activationTarget.createMany({ data: [
    { ...stamp, planFamily: fiber.family, month: new Date('2026-11-01'), source: 'INTERNAL', target: 10 },
    { ...stamp, planFamily: fiber.family, month: new Date('2026-11-01'), source: 'EXTERNAL_CLIENT', target: 4 },
  ] });

  async function makeCrew(name: string, lastName: string) {
    const user = await createUser(prisma, { tenantId, role: 'TECHNICIAN' });
    const leader = await prisma.user.update({ where: { id: user.id }, data: { firstName: tag, lastName } });
    const crew = await prisma.crew.create({ data: { ...stamp, name: `${tag} ${name}`, leaderId: leader.id } });
    return { ...stamp, crewId: crew.id, leaderId: leader.id, municipalityGroup: 'North' };
  }
  const dispatch = await makeCrew('Crew', 'Lead');
  const secondCrew = await makeCrew('Second Crew', 'Second Lead');
  await prisma.jobOrderDispatch.createMany({ data: [
    { ...dispatch, jobOrderId: own.id, dispatchDate: new Date('2026-11-01'), dispatchedAt: before, sequence: 1 },
    { ...secondCrew, jobOrderId: peer.id, dispatchDate: new Date('2026-11-01'), dispatchedAt: first, sequence: 2, statusAtEnd: 'ACTIVATED', endedAt: mid },
    { ...dispatch, jobOrderId: own.id, dispatchDate: new Date('2026-12-01'), dispatchedAt: last, sequence: 1 },
  ] });
  const pulled = await order('PULL', { type: 'MODEM_PULL_OUT', status: 'RESOLVED' });
  const pending = await order('PENDING-PULL', { type: 'MODEM_PULL_OUT', status: 'FOR_DISPATCH' });
  await prisma.modemPullOut.createMany({ data: [
    { ...stamp, jobOrderId: pulled.id, serialNumber: `${tag}-SER`, modemCondition: 'Working', visitedAt: first, createdAt: before, receivedAt: mid, remarks: 'Received' },
    { ...stamp, jobOrderId: pending.id, createdAt: last, remarks: 'Awaiting visit' },
  ] });

  const option = (kind: LogOptionKind, name: string) => prisma.logOption.create({ data: { ...stamp, kind, name } });
  const channel = await option('CHANNEL', 'Call');
  const concern = await option('CONCERN', 'Billing');
  const action = await option('ACTION', 'Follow up');
  const category = await option('CX_CATEGORY', 'Feedback');
  const communication = {
    ...stamp, ...agentStamp, customerId, channelId: channel.id, concernId: concern.id, actionId: action.id,
    serviceType: 'AFTER_SALES', status: 'FOR_REQUEST',
  } as const;
  await prisma.communicationLog.createMany({ data: [
    { ...communication, jobOrderId: own.id, startedAt: first, endedAt: new Date('2026-10-31T16:12:00Z'), remarks: 'First call' },
    { ...communication, startedAt: last, remarks: 'Last call' },
    { ...communication, startedAt: after, remarks: 'Next month' },
  ] });
  const call = { ...agentStamp, customerId };
  const caller = await createUser(prisma, { tenantId, role: 'BC_OFFICER' });
  await prisma.user.update({ where: { id: caller.id }, data: { firstName: tag, lastName: 'Caller' } });
  await prisma.outboundCallLog.createMany({ data: [
    { ...call, callType: 'ADS', callStatus: 'CONTACTED', calledAt: first, remarks: 'Reached' },
    { ...call, createdById: caller.id, callType: 'PDS', callStatus: 'BUSY_TONE', calledAt: last, remarks: 'Try later' },
    { ...call, callType: 'PDS', callStatus: 'CBR', calledAt: after },
  ] });
  await prisma.surveyCallLog.createMany({ data: [
    { ...call, jobOrderId: own.id, type: 'PIS', callStatus: 'CONTACTED', calledAt: first,
      ratings: [5, 4, 3, 2, 1, 2, 3, 4, 1], clientRemarks: 'Clear instructions', remarks: 'Complete' },
    { ...call, createdById: caller.id, jobOrderId: peer.id, type: 'PRS', callStatus: 'CBR', calledAt: last, ratings: [], remarks: 'Call back' },
    { ...call, jobOrderId: own.id, type: 'PRS', callStatus: 'CBR', calledAt: after, ratings: [], remarks: 'Outside range' },
  ] });
  await prisma.customerExperienceLog.create({ data: { ...call, categoryId: category.id, occurredAt: mid } });
  await prisma.inquiry.createMany({ data: [
    { ...call, type: 'CLIENT', concern: 'Plan', occurredAt: mid },
    { ...call, createdById: adminId, type: 'CLIENT', concern: 'Invoice', occurredAt: first },
    { ...call, type: 'CLIENT', concern: 'Outside range', occurredAt: after },
  ] });

  const check = await option('PAYMENT_TYPE', 'Check');
  const cash = await option('PAYMENT_TYPE', 'Cash');
  const bank = await option('BANK', `${tag} Bank`);
  const code = await option('IBAS_CODE', `${tag}-IBAS`);
  const payment = { ...stamp, customerId, collectorId: agentId, paymentTypeId: check.id, bankId: bank.id, ibasCodeId: code.id };
  await prisma.payment.createMany({ data: [
    { ...payment, collectedAt: first, orNumber: `${tag}-OR1`, amount: 1120, ewtRate: 2, netAmount: 1100, remarks: 'Deposit' },
    { ...payment, collectedAt: new Date('2026-10-31T16:01:00Z'), orNumber: `${tag}-OR2`, amount: 250.25, netAmount: 250.25,
      paymentTypeId: cash.id, bankId: null, ibasCodeId: null },
    { ...payment, collectedAt: first, orNumber: `${tag}-DELETED`, amount: 999, netAmount: 999, deletedAt: mid },
    { ...payment, collectedAt: before, orNumber: `${tag}-OCT`, amount: 999, netAmount: 999 },
  ] });
  const businessDay = new Date('2026-11-01');
  // This workbook reads IBAS audit rows, so link the import to synthetic metadata without uploading an unused CSV.
  const importId = randomUUIDv7();
  const fileId = randomUUIDv7();
  await prisma.file.create({
    data: {
      ...stamp, id: fileId, ownerType: 'IBAS_IMPORT', ownerId: importId, kind: 'IBAS_EXPORT', originalName: 'synthetic.csv',
      mimeType: 'text/csv', sizeBytes: 100, sha256: '0'.repeat(64), storageKey: `${tenantId}/${fileId}`,
    },
  });
  await prisma.ibasImport.create({ data: { tenantId, createdById: adminId, id: importId, fileId, collectedOn: businessDay, rowCount: 1, skippedCount: 0 } });
  await prisma.ibasAuditRow.create({
    data: { tenantId, importId, collectedOn: businessDay, rowHash: 'fixture', amount: 1300.25, raw: {} },
  });
  await prisma.dailyCollectionSummary.create({
    data: {
      ...stamp, summaryDate: businessDay, manualTotal: 1340.25, notes: `${tag} reconciled`,
      verifiedById: agentId, verifiedAt: mid, approvedById: adminId, approvedAt: mid,
    },
  });

  const unit = await prisma.unit.create({ data: { ...stamp, name: 'Meters' } });
  const material = await prisma.material.create({
    data: { ...stamp, unitId: unit.id, code: `${tag}-FDC`, description: 'Drop cable', kind: 'REEL', unitPrice: 12.25 },
  });
  const location = await prisma.stockLocation.create({ data: { ...stamp, name: `${tag} Warehouse`, type: 'WAREHOUSE' } });
  const empty = await prisma.stockLocation.create({ data: { ...stamp, name: `${tag} Empty`, type: 'OTHER' } });
  const inventory = { tenantId, materialId: material.id, locationId: location.id };
  const reel = await prisma.reel.create({ data: { ...inventory, ...stamp, reelNo: `${tag}-REEL`, totalMeters: 10, remainingMeters: 8 } });
  await prisma.stockBalance.createMany({ data: [{ ...inventory, quantity: 8 }, { ...inventory, locationId: empty.id, quantity: 0 }] });
  const usage = await prisma.usage.create({ data: { ...stamp, jobOrderId: own.id, locationId: location.id } });
  const movement = { ...inventory, reelId: reel.id, createdById: adminId };
  await prisma.stockMovement.createMany({ data: [
    { ...movement, type: 'DELIVERY', createdAt: first, quantity: 10, sourceType: 'DELIVERY', sourceId: randomUUIDv7() },
    { ...movement, type: 'USAGE', createdAt: last, quantity: -2, sourceType: 'USAGE', sourceId: usage.id },
    { ...movement, reelId: null, locationId: empty.id, type: 'ADJUSTMENT', createdAt: before, quantity: -1, sourceType: 'ADJUSTMENT', sourceId: randomUUIDv7() },
  ] });

  // Inventory summary: crew and other stock, a different serial count per status, a soft-deleted serial and an inactive material.
  const modem = await prisma.material.create({ data: { ...stamp, unitId: unit.id, code: `${tag}-MODEM`, description: 'Modem', kind: 'SERIALIZED' } });
  const retired = await prisma.material.create({
    data: { ...stamp, unitId: unit.id, code: `${tag}-OLD`, description: 'Old clamp', kind: 'BULK', isActive: false },
  });
  const crewStock = await prisma.stockLocation.create({ data: { ...stamp, name: `${tag} Crew Stock`, type: 'CREW' } });
  await prisma.stockBalance.createMany({ data: [
    { tenantId, materialId: modem.id, locationId: crewStock.id, quantity: 3 },
    { tenantId, materialId: modem.id, locationId: empty.id, quantity: 2 },
    { tenantId, materialId: retired.id, locationId: location.id, quantity: 5 },
  ] });
  const statuses = ['INSTALLED', 'DEFECTIVE', 'DEFECTIVE', 'PULLED_OUT', 'PULLED_OUT', 'PULLED_OUT', 'TERMINATED', 'TERMINATED', 'TERMINATED', 'TERMINATED'] as const;
  await prisma.serial.createMany({ data: [
    ...statuses.map((status, i) => ({ ...stamp, materialId: modem.id, serialNo: `${tag}-SN${i}`, status, locationId: status === 'INSTALLED' ? null : location.id })),
    { ...stamp, materialId: modem.id, serialNo: `${tag}-SN-DELETED`, status: 'DEFECTIVE' as const, locationId: location.id, deletedAt: mid },
  ] });

  const crimper = await prisma.tool.create({ data: { ...stamp, name: `${tag} Crimper` } });
  const splicer = await prisma.tool.create({ data: { ...stamp, name: `${tag} Splicer` } });
  const technician = await createUser(prisma, { tenantId, role: 'TECHNICIAN' });
  await prisma.user.update({ where: { id: technician.id }, data: { firstName: tag, lastName: 'Tech' } });
  const declare = (
    data: Omit<Prisma.ToolDeclarationUncheckedCreateInput, 'tenantId' | 'technicianId' | 'createdById' | 'updatedById'>,
    items: Prisma.ToolDeclarationItemUncheckedCreateWithoutDeclarationInput[],
  ) => prisma.toolDeclaration.create({ data: { ...stamp, technicianId: technician.id, ...data, items: { create: items } } });
  const declared = await declare({ category: 'OSP', createdAt: mid, issueDate: new Date('2026-11-09') },
    [{ toolId: splicer.id, good: 1 }, { toolId: crimper.id, good: 2, defective: 1 }]);
  await declare({ category: 'SLI_SLR', createdAt: last, remarks: 'Spare' }, [{ toolId: crimper.id, good: 1, missing: 3, returned: 4 }]);
  await declare({ category: 'OSP', createdAt: mid, deletedAt: mid, remarks: 'Withdrawn' }, [{ toolId: crimper.id, good: 50 }]);
  await declare({ category: 'OSP', createdAt: before, remarks: 'October' }, [{ toolId: crimper.id, good: 50 }]);
  // Metadata only: the export counts evidence and never reads the bytes.
  await prisma.file.createMany({ data: [null, null, mid].map((deletedAt, i) => {
    const id = randomUUIDv7();
    return {
      ...stamp, id, ownerType: 'TOOL_DECLARATION' as const, ownerId: declared.id, kind: 'DECLARATION_EVIDENCE' as const, originalName: `photo-${i}.png`,
      mimeType: 'image/png', sizeBytes: 100, sha256: '0'.repeat(64), storageKey: `${tenantId}/${id}`, deletedAt,
    };
  }) });
}

type Cell = string | number | null;
interface WorkbookExpectation {
  sheet: string;
  headers: string;
  rows: Cell[][];
  money?: string[];
}

const start = '2026-11-01 00:00';
const middle = '2026-11-10 10:00';
const end = '2026-11-30 23:59';
const own = 'Own Agent';
const peer = 'Peer Admin';
const caller = 'Local Caller';
const subscriber = 'Local Subscriber';
const account = 'Local-1001';
const fiber = 'Fiber Export';
const warehouse = 'Local Warehouse';
const quantity = 8;
const price = 12.25;

// These are customer-facing cells. Keep them independent of the production column definitions and query output.
export const workbookExpectations = {
  job_orders: {
    sheet: 'Job orders',
    headers: 'JO number|Type|Status|Hold reason|Source|Customer|Account no.|Plan|Agent|Created|Dispatched|Completed|Activated|City|Barangay',
    rows: [
      ['Local-OWN', 'ACTIVATION', 'ACTIVATED', null, 'INTERNAL', subscriber, account, 'Local Fiber 100', own, start, null, null, middle, 'Coron', 'Town Proper'],
      ['Local-PEER', 'ACTIVATION', 'ACTIVATED', null, 'INTERNAL', subscriber, account, 'Local Fiber 200', peer, middle, null, null, end, 'Coron', 'Town Proper'],
    ],
  },
  sales: {
    sheet: 'Close deals',
    headers: 'Closed|JO number|Customer|Plan family|Plan|Points|Sales source|Agent|External agent|Status|Activated',
    rows: [
      [start, 'Local-OWN', subscriber, fiber, 'Local Fiber 100', 5, 'Local Referral', own, 'Local Broker', 'ACTIVATED', middle],
      [middle, 'Local-PEER', subscriber, fiber, 'Local Fiber 200', 7, 'Local Referral', peer, 'Local Broker', 'ACTIVATED', end],
      [end, 'Local-CLOSE-ONLY', subscriber, fiber, 'Local Fiber 100', 5, 'Local Referral', own, 'Local Broker', 'FOR_VERIFICATION', null],
    ],
  },
  sales_agent_performance: {
    sheet: 'Sales agent performance',
    headers: 'Month|Agent|Close deals|Activations|Points (activated)',
    rows: [['2026-11', own, 2, 1, 5], ['2026-11', peer, 1, 2, 7 + 7]],
  },
  activation_targets: {
    sheet: 'Activation targets vs actual',
    headers: 'Month|Plan family|Source|Target|Activations|Variance',
    rows: [
      ['2026-11', fiber, 'INTERNAL', 10, 2, 2 - 10],
      ['2026-11', fiber, 'EXTERNAL_CLIENT', 4, 0, 0 - 4],
      ['2026-11', 'wireless export', 'CONVERGE', null, 1, null],
    ],
  },
  activations_by_municipality: {
    sheet: 'Activations by municipality',
    headers: 'Province|City / municipality|Plan family|Activations',
    rows: [['Palawan', 'Coron', fiber, 2], ['Palawan', 'El Nido', 'Wireless Export', 1]],
  },
  dispatch_results: {
    sheet: 'Dispatch results',
    headers: 'Dispatch day|Seq.|JO number|Type|Crew|Leader|Municipality group|Result|Ended',
    rows: [
      ['2026-11-01', 1, 'Local-OWN', 'ACTIVATION', 'Local Crew', 'Local Lead', 'North', 'OPEN', null],
      ['2026-11-01', 2, 'Local-PEER', 'ACTIVATION', 'Local Second Crew', 'Local Second Lead', 'North', 'ACTIVATED', middle],
    ],
  },
  modem_pull_outs: {
    sheet: 'Modem pull-outs',
    headers: 'JO number|Customer|Account no.|JO status|Visited|Serial|Condition|Received in warehouse|Remarks',
    rows: [
      ['Local-PULL', subscriber, account, 'RESOLVED', start, 'Local-SER', 'Working', middle, 'Received'],
      ['Local-PENDING-PULL', subscriber, account, 'FOR_DISPATCH', null, null, null, null, 'Awaiting visit'],
    ],
  },
  communication_logs: {
    sheet: 'Communication logs',
    headers: 'Started|Ended|Customer|Account no.|Channel|Service type|Concern|Action|Status|JO number|JO status|Remarks|Encoded by',
    rows: [
      [start, '2026-11-01 00:12', subscriber, account, 'Call', 'AFTER_SALES', 'Billing', 'Follow up', 'FOR_REQUEST', 'Local-OWN', 'ACTIVATED', 'First call', own],
      [end, null, subscriber, account, 'Call', 'AFTER_SALES', 'Billing', 'Follow up', 'FOR_REQUEST', null, null, 'Last call', own],
    ],
  },
  outbound_calls: {
    sheet: 'ADS - PDS call-outs',
    headers: 'Called|Call type|Customer|Account no.|Outcome|Remarks|Called by',
    rows: [[start, 'ADS', subscriber, account, 'CONTACTED', 'Reached', own], [end, 'PDS', subscriber, account, 'BUSY_TONE', 'Try later', caller]],
  },
  surveys: {
    sheet: 'Survey call logs',
    headers: 'Called|Type|JO number|Customer|Outcome|Rating 1|Rating 2|Rating 3|Rating 4|Rating 5|Rating 6|Rating 7|Rating 8|Rating 9|Client remarks|Remarks|Called by',
    rows: [
      [start, 'PIS', 'Local-OWN', subscriber, 'CONTACTED', 5, 4, 3, 2, 1, 2, 3, 4, 1, 'Clear instructions', 'Complete', own],
      [end, 'PRS', 'Local-PEER', subscriber, 'CBR', null, null, null, null, null, null, null, null, null, null, 'Call back', caller],
    ],
  },
  bc_productivity: {
    sheet: 'Business center productivity',
    headers: 'User|Communication logs|Call-outs|Surveys|CX logs|Inquiries|Total',
    rows: [[own, 2, 1, 1, 1, 1, 2 + 1 + 1 + 1 + 1], [caller, 0, 1, 1, 0, 0, 1 + 1], [peer, 0, 0, 0, 0, 1, 1]],
  },
  payments: {
    sheet: 'Payments',
    headers: 'Collected|OR number|Customer|Account no.|Payment type|Bank|IBAS code|Amount|EWT %|Net|Collector|Remarks',
    rows: [
      [start, 'Local-OR1', subscriber, account, 'Check', 'Local Bank', 'Local-IBAS', 1120, 2, 1100, own, 'Deposit'],
      ['2026-11-01 00:01', 'Local-OR2', subscriber, account, 'Cash', null, null, 250.25, null, 250.25, own, null],
    ],
    money: ['Amount', 'Net'],
  },
  collection_days: {
    sheet: 'Daily collections',
    headers: 'Day|System (net)|IBAS|Manual|Verified by|Approved by|Notes',
    rows: [
      ['2026-11-01', 1100 + 250.25, 1300.25, 1340.25, own, peer, 'Local reconciled'],
      ['2026-11-02', 0, 0, null, '', '', null],
    ],
    money: ['System (net)', 'IBAS', 'Manual'],
  },
  stock_balances: {
    sheet: 'Stock balances (now)',
    headers: 'Material code|Description|Kind|Unit|Location|Location type|Quantity|Unit price',
    rows: [
      ['Local-FDC', 'Drop cable', 'REEL', 'Meters', warehouse, 'WAREHOUSE', quantity, price],
      ['Local-MODEM', 'Modem', 'SERIALIZED', 'Meters', 'Local Crew Stock', 'CREW', 3, null],
      ['Local-MODEM', 'Modem', 'SERIALIZED', 'Meters', 'Local Empty', 'OTHER', 2, null],
      ['Local-OLD', 'Old clamp', 'BULK', 'Meters', warehouse, 'WAREHOUSE', 5, null],
    ],
    money: ['Unit price'],
  },
  inventory_summary: {
    sheet: 'Inventory summary (now)',
    headers: 'Material code|Description|Kind|Usable: warehouses|Usable: crews|Usable: other|Installed|Defective|Pulled out|Terminated',
    rows: [['Local-FDC', 'Drop cable', 'REEL', quantity, 0, 0, 0, 0, 0, 0], ['Local-MODEM', 'Modem', 'SERIALIZED', 0, 3, 2, 1, 2, 3, 4]],
  },
  stock_movements: {
    sheet: 'Stock movements',
    headers: 'When|Movement|Material code|Description|Location|Quantity|Serial|Reel|Document|JO number|By',
    rows: [
      [start, 'DELIVERY', 'Local-FDC', 'Drop cable', warehouse, 10, null, 'Local-REEL', 'DELIVERY', null, peer],
      [end, 'USAGE', 'Local-FDC', 'Drop cable', warehouse, -2, null, 'Local-REEL', 'USAGE', 'Local-OWN', peer],
    ],
  },
  tool_declarations: {
    sheet: 'Tool declarations',
    headers: 'Created|Technician|Category|Issue date|Items|Evidence files|Remarks',
    rows: [
      [middle, 'Local Tech', 'OSP', '2026-11-09',
        'Local Crimper: good 2, defective 1, missing 0, returned 0; Local Splicer: good 1, defective 0, missing 0, returned 0', 2, null],
      [end, 'Local Tech', 'SLI_SLR', null, 'Local Crimper: good 1, defective 0, missing 3, returned 4', 0, 'Spare'],
    ],
  },
  declaration_summary: {
    sheet: 'Declaration summary',
    headers: 'Tool|Declarations|Good|Defective|Missing|Returned',
    rows: [['Local Crimper', 2, 2 + 1, 1, 3, 4], ['Local Splicer', 1, 1, 0, 0, 0]],
  },
} satisfies Record<string, WorkbookExpectation>;
