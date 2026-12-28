import type { Module } from '@nexus/shared';
import { Prisma, type LocationType, type SerialStatus } from '../generated/prisma/client.js';

/** What a report query gets. `agentId` is set when the requester only sees their own sales (SALES_AGENT). */
export interface ReportContext {
  tenantId: string;
  tz: string;
  from: string;
  to: string;
  agentId: string | null;
}

export interface Column {
  header: string;
  key: string;
  kind?: 'money' | 'number';
  width?: number;
}

export interface ReportDefinition {
  title: string;
  /** Who may run it: roles with R on this module (0003), the same rule the module's screens use. */
  module: Module;
  /** false = a snapshot of now (balances); true = the from/to business days are required and always applied (CRM D26). */
  range: boolean;
  /** true = an "own" scope narrows it to the requester's sales; false = refused for own-scope roles. */
  ownable: boolean;
  columns: Column[];
  query: (c: ReportContext) => Prisma.Sql;
}

// Column names below are constants; values always go through parameters.
const inRange = (c: ReportContext, col: string) =>
  Prisma.sql`(${Prisma.raw(col)} AT TIME ZONE ${c.tz})::date BETWEEN ${c.from}::date AND ${c.to}::date`;
const local = (c: ReportContext, col: string) => Prisma.sql`to_char(${Prisma.raw(col)} AT TIME ZONE ${c.tz}, 'YYYY-MM-DD HH24:MI')`;
const ownAgent = (c: ReportContext, col: string) => (c.agentId ? Prisma.sql`AND ${Prisma.raw(col)} = ${c.agentId}::uuid` : Prisma.empty);
const person = (alias: string) => Prisma.raw(`concat_ws(' ', ${alias}.first_name, ${alias}.last_name)`);

// For inventory_summary: per material `m`, one subquery per column so balances and serials cannot multiply each other.
const usable = (c: ReportContext, type: LocationType) => Prisma.sql`(
        SELECT coalesce(sum(b.quantity), 0)::int FROM stock_balances b JOIN stock_locations l ON l.id = b.location_id
        WHERE b.tenant_id = ${c.tenantId}::uuid AND b.material_id = m.id AND l.type = ${type}::"LocationType")`;
const serialCount = (c: ReportContext, status: SerialStatus) => Prisma.sql`(
        SELECT count(*)::int FROM serials s
        WHERE s.tenant_id = ${c.tenantId}::uuid AND s.material_id = m.id AND s.status = ${status}::"SerialStatus" AND s.deleted_at IS NULL)`;

export const REPORTS = {
  job_orders: {
    title: 'Job orders',
    module: 'JOB_ORDERS',
    range: true,
    ownable: true,
    columns: [
      { header: 'JO number', key: 'jo_number', width: 20 },
      { header: 'Type', key: 'type' },
      { header: 'Status', key: 'status', width: 16 },
      { header: 'Hold reason', key: 'hold_reason', width: 16 },
      { header: 'Source', key: 'source' },
      { header: 'Customer', key: 'customer', width: 24 },
      { header: 'Account no.', key: 'account_number' },
      { header: 'Plan', key: 'plan', width: 20 },
      { header: 'Agent', key: 'agent', width: 20 },
      { header: 'Created', key: 'jo_at', width: 17 },
      { header: 'Dispatched', key: 'dispatched_at', width: 17 },
      { header: 'Completed', key: 'completed_at', width: 17 },
      { header: 'Activated', key: 'activated_at', width: 17 },
      { header: 'City', key: 'service_city' },
      { header: 'Barangay', key: 'service_barangay' },
    ],
    query: (c) => Prisma.sql`
      SELECT j.jo_number, j.type, j.status, j.hold_reason, j.source, ${person('cu')} AS customer, cu.account_number,
             p.name AS plan, ${person('ag')} AS agent, ${local(c, 'j.jo_at')} AS jo_at, ${local(c, 'j.dispatched_at')} AS dispatched_at,
             ${local(c, 'j.completed_at')} AS completed_at, ${local(c, 'j.activated_at')} AS activated_at, j.service_city, j.service_barangay
      FROM job_orders j JOIN customers cu ON cu.id = j.customer_id
      LEFT JOIN plans p ON p.id = j.plan_id LEFT JOIN users ag ON ag.id = j.agent_id
      WHERE j.tenant_id = ${c.tenantId}::uuid AND j.deleted_at IS NULL AND ${inRange(c, 'j.jo_at')} ${ownAgent(c, 'j.agent_id')}
      ORDER BY j.jo_at`,
  },

  sales: {
    title: 'Close deals',
    module: 'SALES',
    range: true,
    ownable: true,
    columns: [
      { header: 'Closed', key: 'closed_deal_at', width: 17 },
      { header: 'JO number', key: 'jo_number', width: 20 },
      { header: 'Customer', key: 'customer', width: 24 },
      { header: 'Plan family', key: 'plan_family', width: 16 },
      { header: 'Plan', key: 'plan', width: 20 },
      { header: 'Points', key: 'points', kind: 'number' },
      { header: 'Sales source', key: 'sales_source', width: 18 },
      { header: 'Agent', key: 'agent', width: 20 },
      { header: 'External agent', key: 'external_agent', width: 20 },
      { header: 'Status', key: 'status', width: 16 },
      { header: 'Activated', key: 'activated_at', width: 17 },
    ],
    query: (c) => Prisma.sql`
      SELECT ${local(c, 'j.closed_deal_at')} AS closed_deal_at, j.jo_number, ${person('cu')} AS customer, p.family AS plan_family, p.name AS plan,
             p.points, ss.name AS sales_source, ${person('ag')} AS agent, ${person('ea')} AS external_agent, j.status,
             ${local(c, 'j.activated_at')} AS activated_at
      FROM job_orders j JOIN customers cu ON cu.id = j.customer_id
      LEFT JOIN plans p ON p.id = j.plan_id LEFT JOIN sales_sources ss ON ss.id = j.sales_source_id
      LEFT JOIN users ag ON ag.id = j.agent_id LEFT JOIN external_agents ea ON ea.id = j.external_agent_id
      WHERE j.tenant_id = ${c.tenantId}::uuid AND j.deleted_at IS NULL AND j.type = 'ACTIVATION' AND j.closed_deal_at IS NOT NULL
        AND ${inRange(c, 'j.closed_deal_at')} ${ownAgent(c, 'j.agent_id')}
      ORDER BY j.closed_deal_at`,
  },

  // Replaces sales_agent_performance_comparison_mom and mtd_sales_tagging: per agent and month, with plan points.
  sales_agent_performance: {
    title: 'Sales agent performance',
    module: 'SALES',
    range: true,
    ownable: true,
    columns: [
      { header: 'Month', key: 'month' },
      { header: 'Agent', key: 'agent', width: 24 },
      { header: 'Close deals', key: 'close_deals', kind: 'number' },
      { header: 'Activations', key: 'activations', kind: 'number' },
      { header: 'Points (activated)', key: 'points', kind: 'number' },
    ],
    query: (c) => Prisma.sql`
      WITH events AS (
        SELECT j.agent_id, to_char(j.closed_deal_at AT TIME ZONE ${c.tz}, 'YYYY-MM') AS month, 1 AS close_deal, 0 AS activation, 0 AS points
        FROM job_orders j
        WHERE j.tenant_id = ${c.tenantId}::uuid AND j.deleted_at IS NULL AND j.type = 'ACTIVATION' AND j.closed_deal_at IS NOT NULL
          AND ${inRange(c, 'j.closed_deal_at')} ${ownAgent(c, 'j.agent_id')}
        UNION ALL
        SELECT j.agent_id, to_char(j.activated_at AT TIME ZONE ${c.tz}, 'YYYY-MM'), 0, 1, coalesce(p.points, 0)
        FROM job_orders j LEFT JOIN plans p ON p.id = j.plan_id
        WHERE j.tenant_id = ${c.tenantId}::uuid AND j.deleted_at IS NULL AND j.type = 'ACTIVATION' AND j.status = 'ACTIVATED'
          AND j.activated_at IS NOT NULL AND ${inRange(c, 'j.activated_at')} ${ownAgent(c, 'j.agent_id')}
      )
      SELECT e.month, coalesce(${person('u')}, '(no agent)') AS agent, sum(e.close_deal)::int AS close_deals,
             sum(e.activation)::int AS activations, sum(e.points)::int AS points
      FROM events e LEFT JOIN users u ON u.id = e.agent_id
      GROUP BY e.month, u.id, u.first_name, u.last_name ORDER BY e.month, agent`,
  },

  // Replaces sales_target and variance_by_plan: every month in the range, targets against activations.
  activation_targets: {
    title: 'Activation targets vs actual',
    module: 'SALES',
    range: true,
    ownable: false,
    columns: [
      { header: 'Month', key: 'month' },
      { header: 'Plan family', key: 'plan_family', width: 18 },
      { header: 'Source', key: 'source', width: 16 },
      { header: 'Target', key: 'target', kind: 'number' },
      { header: 'Activations', key: 'activations', kind: 'number' },
      { header: 'Variance', key: 'variance', kind: 'number' },
    ],
    query: (c) => Prisma.sql`
      WITH actual AS (
        SELECT to_char(j.activated_at AT TIME ZONE ${c.tz}, 'YYYY-MM') AS month, lower(p.family) AS family, j.source, count(*)::int AS n
        FROM job_orders j JOIN plans p ON p.id = j.plan_id
        WHERE j.tenant_id = ${c.tenantId}::uuid AND j.deleted_at IS NULL AND j.type = 'ACTIVATION' AND j.status = 'ACTIVATED'
          AND ${inRange(c, 'j.activated_at')}
        GROUP BY 1, 2, 3
      ), goal AS (
        SELECT to_char(t.month, 'YYYY-MM') AS month, lower(t.plan_family::text) AS family, t.plan_family::text AS label, t.source, t.target
        FROM activation_targets t
        WHERE t.tenant_id = ${c.tenantId}::uuid
          AND t.month BETWEEN date_trunc('month', ${c.from}::date) AND ${c.to}::date
      )
      SELECT coalesce(g.month, a.month) AS month, coalesce(g.label, a.family) AS plan_family, coalesce(g.source, a.source) AS source,
             g.target, coalesce(a.n, 0) AS activations, coalesce(a.n, 0) - g.target AS variance
      FROM goal g FULL JOIN actual a ON a.month = g.month AND a.family = g.family AND a.source = g.source
      ORDER BY 1, 2, 3`,
  },

  activations_by_municipality: {
    title: 'Activations by municipality',
    module: 'SALES',
    range: true,
    ownable: false,
    columns: [
      { header: 'Province', key: 'province', width: 18 },
      { header: 'City / municipality', key: 'city', width: 22 },
      { header: 'Plan family', key: 'plan_family', width: 18 },
      { header: 'Activations', key: 'activations', kind: 'number' },
    ],
    query: (c) => Prisma.sql`
      SELECT j.service_province AS province, j.service_city AS city, p.family AS plan_family, count(*)::int AS activations
      FROM job_orders j LEFT JOIN plans p ON p.id = j.plan_id
      WHERE j.tenant_id = ${c.tenantId}::uuid AND j.deleted_at IS NULL AND j.type = 'ACTIVATION' AND j.status = 'ACTIVATED'
        AND ${inRange(c, 'j.activated_at')}
      GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,
  },

  dispatch_results: {
    title: 'Dispatch results',
    module: 'DISPATCH',
    range: true,
    ownable: false,
    columns: [
      { header: 'Dispatch day', key: 'dispatch_date' },
      { header: 'Seq.', key: 'sequence', kind: 'number' },
      { header: 'JO number', key: 'jo_number', width: 20 },
      { header: 'Type', key: 'type' },
      { header: 'Crew', key: 'crew', width: 18 },
      { header: 'Leader', key: 'leader', width: 20 },
      { header: 'Municipality group', key: 'municipality_group', width: 18 },
      { header: 'Result', key: 'status_at_end', width: 16 },
      { header: 'Ended', key: 'ended_at', width: 17 },
    ],
    query: (c) => Prisma.sql`
      SELECT to_char(d.dispatch_date, 'YYYY-MM-DD') AS dispatch_date, d.sequence, j.jo_number, j.type, cr.name AS crew,
             ${person('l')} AS leader, d.municipality_group, coalesce(d.status_at_end::text, 'OPEN') AS status_at_end,
             ${local(c, 'd.ended_at')} AS ended_at
      FROM job_order_dispatches d JOIN job_orders j ON j.id = d.job_order_id
      LEFT JOIN crews cr ON cr.id = d.crew_id LEFT JOIN users l ON l.id = d.leader_id
      WHERE d.tenant_id = ${c.tenantId}::uuid AND d.dispatch_date BETWEEN ${c.from}::date AND ${c.to}::date
      ORDER BY d.dispatch_date, d.sequence NULLS LAST, j.jo_number`,
  },

  // Legacy modem_pull_out report; the JO side lives with job orders.
  modem_pull_outs: {
    title: 'Modem pull-outs',
    module: 'JOB_ORDERS',
    range: true,
    ownable: false,
    columns: [
      { header: 'JO number', key: 'jo_number', width: 20 },
      { header: 'Customer', key: 'customer', width: 24 },
      { header: 'Account no.', key: 'account_number' },
      { header: 'JO status', key: 'status', width: 16 },
      { header: 'Visited', key: 'visited_at', width: 17 },
      { header: 'Serial', key: 'serial_number', width: 18 },
      { header: 'Condition', key: 'modem_condition', width: 16 },
      { header: 'Received in warehouse', key: 'received_at', width: 17 },
      { header: 'Remarks', key: 'remarks', width: 30 },
    ],
    query: (c) => Prisma.sql`
      SELECT j.jo_number, ${person('cu')} AS customer, cu.account_number, j.status, ${local(c, 'm.visited_at')} AS visited_at,
             m.serial_number, m.modem_condition, ${local(c, 'm.received_at')} AS received_at, m.remarks
      FROM modem_pull_outs m JOIN job_orders j ON j.id = m.job_order_id JOIN customers cu ON cu.id = j.customer_id
      WHERE m.tenant_id = ${c.tenantId}::uuid AND ${inRange(c, 'coalesce(m.visited_at, m.created_at)')}
      ORDER BY coalesce(m.visited_at, m.created_at)`,
  },

  communication_logs: {
    title: 'Communication logs',
    module: 'BUSINESS_CENTER',
    range: true,
    ownable: false,
    columns: [
      { header: 'Started', key: 'started_at', width: 17 },
      { header: 'Ended', key: 'ended_at', width: 17 },
      { header: 'Customer', key: 'customer', width: 24 },
      { header: 'Account no.', key: 'account_number' },
      { header: 'Channel', key: 'channel' },
      { header: 'Service type', key: 'service_type', width: 14 },
      { header: 'Concern', key: 'concern', width: 20 },
      { header: 'Action', key: 'action', width: 18 },
      { header: 'Status', key: 'status' },
      { header: 'JO number', key: 'jo_number', width: 20 },
      { header: 'JO status', key: 'jo_status', width: 16 },
      { header: 'Remarks', key: 'remarks', width: 30 },
      { header: 'Encoded by', key: 'encoded_by', width: 20 },
    ],
    query: (c) => Prisma.sql`
      SELECT ${local(c, 'l.started_at')} AS started_at, ${local(c, 'l.ended_at')} AS ended_at, ${person('cu')} AS customer, cu.account_number,
             ch.name AS channel, l.service_type, co.name AS concern, ac.name AS action, l.status, j.jo_number, j.status AS jo_status,
             l.remarks, ${person('u')} AS encoded_by
      FROM communication_logs l JOIN customers cu ON cu.id = l.customer_id
      JOIN log_options ch ON ch.id = l.channel_id JOIN log_options co ON co.id = l.concern_id
      LEFT JOIN log_options ac ON ac.id = l.action_id LEFT JOIN job_orders j ON j.id = l.job_order_id
      JOIN users u ON u.id = l.created_by
      WHERE l.tenant_id = ${c.tenantId}::uuid AND ${inRange(c, 'l.started_at')}
      ORDER BY l.started_at`,
  },

  // Legacy ads_call_logs + pds_call_logs: one sheet with the call type as a column.
  outbound_calls: {
    title: 'ADS / PDS call-outs',
    module: 'BUSINESS_CENTER',
    range: true,
    ownable: false,
    columns: [
      { header: 'Called', key: 'called_at', width: 17 },
      { header: 'Call type', key: 'call_type' },
      { header: 'Customer', key: 'customer', width: 24 },
      { header: 'Account no.', key: 'account_number' },
      { header: 'Outcome', key: 'call_status', width: 16 },
      { header: 'Remarks', key: 'remarks', width: 30 },
      { header: 'Called by', key: 'called_by', width: 20 },
    ],
    query: (c) => Prisma.sql`
      SELECT ${local(c, 'o.called_at')} AS called_at, o.call_type, ${person('cu')} AS customer, cu.account_number, o.call_status,
             o.remarks, ${person('u')} AS called_by
      FROM outbound_call_logs o JOIN customers cu ON cu.id = o.customer_id JOIN users u ON u.id = o.created_by
      WHERE o.tenant_id = ${c.tenantId}::uuid AND ${inRange(c, 'o.called_at')}
      ORDER BY o.called_at`,
  },

  surveys: {
    title: 'Survey call logs',
    module: 'BUSINESS_CENTER',
    range: true,
    ownable: false,
    columns: [
      { header: 'Called', key: 'called_at', width: 17 },
      { header: 'Type', key: 'type' },
      { header: 'JO number', key: 'jo_number', width: 20 },
      { header: 'Customer', key: 'customer', width: 24 },
      { header: 'Outcome', key: 'call_status', width: 16 },
      ...Array.from({ length: 9 }, (_, i) => ({ header: `Rating ${i + 1}`, key: `rating_${i + 1}`, kind: 'number' as const })),
      { header: 'Client remarks', key: 'client_remarks', width: 30 },
      { header: 'Remarks', key: 'remarks', width: 30 },
      { header: 'Called by', key: 'called_by', width: 20 },
    ],
    query: (c) => Prisma.sql`
      SELECT ${local(c, 's.called_at')} AS called_at, s.type, j.jo_number, ${person('cu')} AS customer, s.call_status,
             s.ratings[1] AS rating_1, s.ratings[2] AS rating_2, s.ratings[3] AS rating_3, s.ratings[4] AS rating_4, s.ratings[5] AS rating_5,
             s.ratings[6] AS rating_6, s.ratings[7] AS rating_7, s.ratings[8] AS rating_8, s.ratings[9] AS rating_9,
             s.client_remarks, s.remarks, ${person('u')} AS called_by
      FROM survey_call_logs s JOIN job_orders j ON j.id = s.job_order_id JOIN customers cu ON cu.id = s.customer_id
      JOIN users u ON u.id = s.created_by
      WHERE s.tenant_id = ${c.tenantId}::uuid AND ${inRange(c, 's.called_at')}
      ORDER BY s.called_at`,
  },

  // Legacy bc_productivity_summary: entries per user and kind.
  bc_productivity: {
    title: 'Business center productivity',
    module: 'BUSINESS_CENTER',
    range: true,
    ownable: false,
    columns: [
      { header: 'User', key: 'user_name', width: 24 },
      { header: 'Communication logs', key: 'communication', kind: 'number' },
      { header: 'Call-outs', key: 'outbound', kind: 'number' },
      { header: 'Surveys', key: 'surveys', kind: 'number' },
      { header: 'CX logs', key: 'cx', kind: 'number' },
      { header: 'Inquiries', key: 'inquiries', kind: 'number' },
      { header: 'Total', key: 'total', kind: 'number' },
    ],
    query: (c) => Prisma.sql`
      WITH e AS (
        SELECT created_by, 'communication' AS k FROM communication_logs WHERE tenant_id = ${c.tenantId}::uuid AND ${inRange(c, 'started_at')}
        UNION ALL SELECT created_by, 'outbound' FROM outbound_call_logs WHERE tenant_id = ${c.tenantId}::uuid AND ${inRange(c, 'called_at')}
        UNION ALL SELECT created_by, 'surveys' FROM survey_call_logs WHERE tenant_id = ${c.tenantId}::uuid AND ${inRange(c, 'called_at')}
        UNION ALL SELECT created_by, 'cx' FROM customer_experience_logs WHERE tenant_id = ${c.tenantId}::uuid AND ${inRange(c, 'occurred_at')}
        UNION ALL SELECT created_by, 'inquiries' FROM inquiries WHERE tenant_id = ${c.tenantId}::uuid AND ${inRange(c, 'occurred_at')}
      )
      SELECT ${person('u')} AS user_name,
             count(*) FILTER (WHERE k = 'communication')::int AS communication, count(*) FILTER (WHERE k = 'outbound')::int AS outbound,
             count(*) FILTER (WHERE k = 'surveys')::int AS surveys, count(*) FILTER (WHERE k = 'cx')::int AS cx,
             count(*) FILTER (WHERE k = 'inquiries')::int AS inquiries, count(*)::int AS total
      FROM e JOIN users u ON u.id = e.created_by
      GROUP BY u.id, u.first_name, u.last_name ORDER BY total DESC, user_name`,
  },

  payments: {
    title: 'Payments',
    module: 'COLLECTIONS',
    range: true,
    ownable: false,
    columns: [
      { header: 'Collected', key: 'collected_at', width: 17 },
      { header: 'OR number', key: 'or_number', width: 16 },
      { header: 'Customer', key: 'customer', width: 24 },
      { header: 'Account no.', key: 'account_number' },
      { header: 'Payment type', key: 'payment_type', width: 14 },
      { header: 'Bank', key: 'bank', width: 14 },
      { header: 'IBAS code', key: 'ibas_code' },
      { header: 'Amount', key: 'amount', kind: 'money' },
      { header: 'EWT %', key: 'ewt_rate', kind: 'number' },
      { header: 'Net', key: 'net_amount', kind: 'money' },
      { header: 'Collector', key: 'collector', width: 20 },
      { header: 'Remarks', key: 'remarks', width: 30 },
    ],
    query: (c) => Prisma.sql`
      SELECT ${local(c, 'p.collected_at')} AS collected_at, p.or_number, ${person('cu')} AS customer, cu.account_number,
             pt.name AS payment_type, b.name AS bank, ib.name AS ibas_code, p.amount, p.ewt_rate, p.net_amount,
             ${person('u')} AS collector, p.remarks
      FROM payments p JOIN customers cu ON cu.id = p.customer_id JOIN log_options pt ON pt.id = p.payment_type_id
      LEFT JOIN log_options b ON b.id = p.bank_id LEFT JOIN log_options ib ON ib.id = p.ibas_code_id
      JOIN users u ON u.id = p.collector_id
      WHERE p.tenant_id = ${c.tenantId}::uuid AND p.deleted_at IS NULL AND ${inRange(c, 'p.collected_at')}
      ORDER BY p.collected_at`,
  },

  collection_days: {
    title: 'Daily collections',
    module: 'COLLECTIONS',
    range: true,
    ownable: false,
    columns: [
      { header: 'Day', key: 'day' },
      { header: 'System (net)', key: 'system_total', kind: 'money' },
      { header: 'IBAS', key: 'ibas_total', kind: 'money' },
      { header: 'Manual', key: 'manual_total', kind: 'money' },
      { header: 'Verified by', key: 'verified_by', width: 20 },
      { header: 'Approved by', key: 'approved_by', width: 20 },
      { header: 'Notes', key: 'notes', width: 30 },
    ],
    query: (c) => Prisma.sql`
      SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
             (SELECT coalesce(sum(p.net_amount), 0) FROM payments p WHERE p.tenant_id = ${c.tenantId}::uuid AND p.deleted_at IS NULL
                AND (p.collected_at AT TIME ZONE ${c.tz})::date = d.day) AS system_total,
             (SELECT coalesce(sum(r.amount), 0) FROM ibas_audit_rows r WHERE r.tenant_id = ${c.tenantId}::uuid AND r.collected_on = d.day) AS ibas_total,
             s.manual_total, ${person('v')} AS verified_by, ${person('a')} AS approved_by, s.notes
      FROM generate_series(${c.from}::date, ${c.to}::date, interval '1 day') AS d(day)
      LEFT JOIN daily_collection_summaries s ON s.tenant_id = ${c.tenantId}::uuid AND s.summary_date = d.day
      LEFT JOIN users v ON v.id = s.verified_by LEFT JOIN users a ON a.id = s.approved_by
      ORDER BY d.day`,
  },

  stock_balances: {
    title: 'Stock balances (now)',
    module: 'WAREHOUSE',
    range: false,
    ownable: false,
    columns: [
      { header: 'Material code', key: 'code', width: 16 },
      { header: 'Description', key: 'description', width: 30 },
      { header: 'Kind', key: 'kind' },
      { header: 'Unit', key: 'unit' },
      { header: 'Location', key: 'location', width: 20 },
      { header: 'Location type', key: 'location_type' },
      { header: 'Quantity', key: 'quantity', kind: 'number' },
      { header: 'Unit price', key: 'unit_price', kind: 'money' },
    ],
    query: (c) => Prisma.sql`
      SELECT m.code, m.description, m.kind, un.name AS unit, l.name AS location, l.type AS location_type, b.quantity, m.unit_price
      FROM stock_balances b JOIN materials m ON m.id = b.material_id JOIN stock_locations l ON l.id = b.location_id
      JOIN units un ON un.id = m.unit_id
      WHERE b.tenant_id = ${c.tenantId}::uuid AND b.quantity <> 0
      ORDER BY m.code, l.name`,
  },

  // The same numbers as GET /stock/summary (WarehouseService.summary); reports.e2e-spec.ts compares the two.
  inventory_summary: {
    title: 'Inventory summary (now)',
    module: 'WAREHOUSE',
    range: false,
    ownable: false,
    columns: [
      { header: 'Material code', key: 'code', width: 16 },
      { header: 'Description', key: 'description', width: 30 },
      { header: 'Kind', key: 'kind' },
      { header: 'Usable: warehouses', key: 'warehouse', kind: 'number' },
      { header: 'Usable: crews', key: 'crew', kind: 'number' },
      { header: 'Usable: other', key: 'other', kind: 'number' },
      { header: 'Installed', key: 'installed', kind: 'number' },
      { header: 'Defective', key: 'defective', kind: 'number' },
      { header: 'Pulled out', key: 'pulled_out', kind: 'number' },
      { header: 'Terminated', key: 'terminated', kind: 'number' },
    ],
    query: (c) => Prisma.sql`
      SELECT m.code, m.description, m.kind, ${usable(c, 'WAREHOUSE')} AS warehouse, ${usable(c, 'CREW')} AS crew, ${usable(c, 'OTHER')} AS other,
        ${serialCount(c, 'INSTALLED')} AS installed, ${serialCount(c, 'DEFECTIVE')} AS defective,
        ${serialCount(c, 'PULLED_OUT')} AS pulled_out, ${serialCount(c, 'TERMINATED')} AS terminated
      FROM materials m
      WHERE m.tenant_id = ${c.tenantId}::uuid AND m.is_active
      ORDER BY m.code`,
  },

  stock_movements: {
    title: 'Stock movements',
    module: 'WAREHOUSE',
    range: true,
    ownable: false,
    columns: [
      { header: 'When', key: 'created_at', width: 17 },
      { header: 'Movement', key: 'type', width: 16 },
      { header: 'Material code', key: 'code', width: 16 },
      { header: 'Description', key: 'description', width: 30 },
      { header: 'Location', key: 'location', width: 20 },
      { header: 'Quantity', key: 'quantity', kind: 'number' },
      { header: 'Serial', key: 'serial_no', width: 18 },
      { header: 'Reel', key: 'reel_no', width: 14 },
      { header: 'Document', key: 'source_type' },
      { header: 'JO number', key: 'jo_number', width: 20 },
      { header: 'By', key: 'created_by', width: 20 },
    ],
    query: (c) => Prisma.sql`
      SELECT ${local(c, 'mv.created_at')} AS created_at, mv.type, m.code, m.description, l.name AS location, mv.quantity,
             s.serial_no, r.reel_no, mv.source_type, j.jo_number, ${person('u')} AS created_by
      FROM stock_movements mv JOIN materials m ON m.id = mv.material_id JOIN stock_locations l ON l.id = mv.location_id
      LEFT JOIN serials s ON s.id = mv.serial_id LEFT JOIN reels r ON r.id = mv.reel_id
      LEFT JOIN usages us ON mv.source_type = 'USAGE' AND us.id = mv.source_id LEFT JOIN job_orders j ON j.id = us.job_order_id
      JOIN users u ON u.id = mv.created_by
      WHERE mv.tenant_id = ${c.tenantId}::uuid AND ${inRange(c, 'mv.created_at')}
      ORDER BY mv.created_at, mv.id`,
  },

  // Legacy tech-declaration-logs/export (Inventory F15). A technician's own scope is refused, so nobody exports a colleague's tools.
  tool_declarations: {
    title: 'Tool declarations',
    module: 'TECHNICIAN_PORTAL',
    range: true,
    ownable: false,
    columns: [
      { header: 'Created', key: 'created_at', width: 17 },
      { header: 'Technician', key: 'technician', width: 20 },
      { header: 'Category', key: 'category' },
      { header: 'Issue date', key: 'issue_date' },
      { header: 'Items', key: 'items', width: 60 },
      { header: 'Evidence files', key: 'evidence_files', kind: 'number' },
      { header: 'Remarks', key: 'remarks', width: 30 },
    ],
    query: (c) => Prisma.sql`
      SELECT ${local(c, 'd.created_at')} AS created_at, ${person('t')} AS technician, d.category,
        to_char(d.issue_date, 'YYYY-MM-DD') AS issue_date,
        (SELECT string_agg(concat(tl.name, ': good ', i.good, ', defective ', i.defective, ', missing ', i.missing, ', returned ', i.returned), '; ' ORDER BY tl.name)
           FROM tool_declaration_items i JOIN tools tl ON tl.id = i.tool_id
           WHERE i.declaration_id = d.id AND tl.tenant_id = ${c.tenantId}::uuid) AS items,
        (SELECT count(*)::int FROM files f
           WHERE f.tenant_id = ${c.tenantId}::uuid AND f.owner_type = 'TOOL_DECLARATION' AND f.owner_id = d.id
             AND f.kind = 'DECLARATION_EVIDENCE' AND f.deleted_at IS NULL) AS evidence_files,
        d.remarks
      FROM tool_declarations d JOIN users t ON t.id = d.technician_id
      WHERE d.tenant_id = ${c.tenantId}::uuid AND d.deleted_at IS NULL AND ${inRange(c, 'd.created_at')}
      ORDER BY d.created_at, d.id`,
  },

  // Legacy tech-declarations/export-summary: its grouping is UNKNOWN in the audit; one row per tool is the Nexus shape.
  declaration_summary: {
    title: 'Declaration summary',
    module: 'TECHNICIAN_PORTAL',
    range: true,
    ownable: false,
    columns: [
      { header: 'Tool', key: 'tool', width: 24 },
      { header: 'Declarations', key: 'declarations', kind: 'number' },
      { header: 'Good', key: 'good', kind: 'number' },
      { header: 'Defective', key: 'defective', kind: 'number' },
      { header: 'Missing', key: 'missing', kind: 'number' },
      { header: 'Returned', key: 'returned', kind: 'number' },
    ],
    query: (c) => Prisma.sql`
      SELECT tl.name AS tool, count(*)::int AS declarations, sum(i.good)::int AS good, sum(i.defective)::int AS defective,
             sum(i.missing)::int AS missing, sum(i.returned)::int AS returned
      FROM tool_declarations d JOIN tool_declaration_items i ON i.declaration_id = d.id JOIN tools tl ON tl.id = i.tool_id
      WHERE d.tenant_id = ${c.tenantId}::uuid AND tl.tenant_id = ${c.tenantId}::uuid AND d.deleted_at IS NULL AND ${inRange(c, 'd.created_at')}
      GROUP BY tl.id, tl.name ORDER BY tl.name`,
  },
} satisfies Record<string, ReportDefinition>;

export type ReportType = keyof typeof REPORTS;
export const REPORT_TYPES = Object.keys(REPORTS) as ReportType[];
