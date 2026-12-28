import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Module } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { tenantForCreate } from '../common/tenant-scope.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { readScope } from './access.js';
import { REPORTS, type ReportContext } from './definitions.js';
import type { DashboardQuery } from './reports.dto.js';

const OPEN_STATUSES = ['FOR_DISPATCH', 'DISPATCHED', 'PENDING', 'RESCHEDULED', 'OVERSPAN', 'FULL_NAP'];
const inRange = (c: ReportContext, col: string) =>
  Prisma.sql`(${Prisma.raw(col)} AT TIME ZONE ${c.tz})::date BETWEEN ${c.from}::date AND ${c.to}::date`;
const day = (c: ReportContext, col: string) => Prisma.sql`to_char(${Prisma.raw(col)} AT TIME ZONE ${c.tz}, 'YYYY-MM-DD')`;

/**
 * Dashboard aggregates on Nexus data only (CRM F20–F22; the CRM dispatch dashboard read the Inventory DB).
 * Every number is computed on the server for the tenant and the from/to business days (CRM D26).
 */
@Injectable()
export class DashboardsService {
  constructor(private readonly prisma: PrismaService) {}

  async sales(user: AuthUser, q: DashboardQuery) {
    const c = await this.context(user, q, 'SALES');
    const own = c.agentId ? Prisma.sql`AND j.agent_id = ${c.agentId}::uuid` : Prisma.empty;
    const base = Prisma.sql`j.tenant_id = ${c.tenantId}::uuid AND j.deleted_at IS NULL AND j.type = 'ACTIVATION' ${own}`;
    const closed = Prisma.sql`${base} AND j.closed_deal_at IS NOT NULL AND ${inRange(c, 'j.closed_deal_at')}`;
    const activated = Prisma.sql`${base} AND j.status = 'ACTIVATED' AND ${inRange(c, 'j.activated_at')}`;
    const [byPlanFamily, bySource, byAgent, daily] = await Promise.all([
      this.rows(Prisma.sql`
        SELECT coalesce(family, '(none)') AS "planFamily", sum(cd)::int AS "closeDeals", sum(act)::int AS activations, sum(pts)::int AS points FROM (
          SELECT p.family, 1 AS cd, 0 AS act, 0 AS pts FROM job_orders j LEFT JOIN plans p ON p.id = j.plan_id WHERE ${closed}
          UNION ALL SELECT p.family, 0, 1, coalesce(p.points, 0) FROM job_orders j LEFT JOIN plans p ON p.id = j.plan_id WHERE ${activated}
        ) x GROUP BY 1 ORDER BY 2 DESC, 1`),
      this.rows(Prisma.sql`
        SELECT coalesce(ss.name::text, '(none)') AS source, count(*)::int AS "closeDeals"
        FROM job_orders j LEFT JOIN sales_sources ss ON ss.id = j.sales_source_id WHERE ${closed} GROUP BY 1 ORDER BY 2 DESC, 1`),
      this.rows(Prisma.sql`
        SELECT x.agent_id AS "agentId", coalesce(concat_ws(' ', u.first_name, u.last_name), '(no agent)') AS name,
               sum(cd)::int AS "closeDeals", sum(act)::int AS activations, sum(pts)::int AS points FROM (
          SELECT j.agent_id, 1 AS cd, 0 AS act, 0 AS pts FROM job_orders j WHERE ${closed}
          UNION ALL SELECT j.agent_id, 0, 1, coalesce(p.points, 0) FROM job_orders j LEFT JOIN plans p ON p.id = j.plan_id WHERE ${activated}
        ) x LEFT JOIN users u ON u.id = x.agent_id GROUP BY 1, 2 ORDER BY 5 DESC, 3 DESC LIMIT 50`),
      this.rows(Prisma.sql`
        SELECT d AS day, sum(cd)::int AS "closeDeals", sum(act)::int AS activations FROM (
          SELECT ${day(c, 'j.closed_deal_at')} AS d, 1 AS cd, 0 AS act FROM job_orders j WHERE ${closed}
          UNION ALL SELECT ${day(c, 'j.activated_at')}, 0, 1 FROM job_orders j WHERE ${activated}
        ) x GROUP BY 1 ORDER BY 1`),
    ]);
    // Targets are tenant-wide figures; an agent who sees only their own sales does not get them.
    const targets = c.agentId ? [] : await this.rows(REPORTS.activation_targets.query(c));
    const sum = (k: 'closeDeals' | 'activations' | 'points') => byPlanFamily.reduce((n, r) => n + (r[k] as number), 0);
    return {
      from: c.from,
      to: c.to,
      totals: { closeDeals: sum('closeDeals'), activations: sum('activations'), points: sum('points') },
      byPlanFamily,
      bySource,
      byAgent,
      daily,
      targets,
    };
  }

  async dispatch(user: AuthUser, q: DashboardQuery) {
    const c = await this.context(user, q, 'DISPATCH');
    const rows = Prisma.sql`d.tenant_id = ${c.tenantId}::uuid AND d.dispatch_date BETWEEN ${c.from}::date AND ${c.to}::date`;
    const [backlog, perDay, results, byCrew] = await Promise.all([
      // The current queue, not limited to the range: what is waiting now.
      this.rows(Prisma.sql`
        SELECT status, count(*)::int AS count FROM job_orders
        WHERE tenant_id = ${c.tenantId}::uuid AND deleted_at IS NULL AND status::text IN (${Prisma.join(OPEN_STATUSES)})
        GROUP BY 1 ORDER BY 1`),
      this.rows(Prisma.sql`
        SELECT to_char(d.dispatch_date, 'YYYY-MM-DD') AS day, count(*)::int AS dispatched FROM job_order_dispatches d WHERE ${rows} GROUP BY 1 ORDER BY 1`),
      this.rows(Prisma.sql`
        SELECT coalesce(d.status_at_end::text, 'OPEN') AS result, count(*)::int AS count FROM job_order_dispatches d WHERE ${rows} GROUP BY 1 ORDER BY 2 DESC`),
      this.rows(Prisma.sql`
        SELECT coalesce(cr.name::text, '(no crew)') AS crew, count(*)::int AS dispatched,
               count(*) FILTER (WHERE d.status_at_end IN ('FOC_INSTALLED', 'ACTIVATED', 'RESOLVED'))::int AS completed
        FROM job_order_dispatches d LEFT JOIN crews cr ON cr.id = d.crew_id WHERE ${rows} GROUP BY 1 ORDER BY 2 DESC, 1`),
    ]);
    return { from: c.from, to: c.to, backlog, perDay, results, byCrew };
  }

  async businessCenter(user: AuthUser, q: DashboardQuery) {
    const c = await this.context(user, q, 'BUSINESS_CENTER');
    const t = c.tenantId;
    const [byChannel, byStatus, outbound, surveys, ratings, cx, openOutages] = await Promise.all([
      this.rows(Prisma.sql`
        SELECT o.name AS channel, count(*)::int AS count FROM communication_logs l JOIN log_options o ON o.id = l.channel_id
        WHERE l.tenant_id = ${t}::uuid AND ${inRange(c, 'l.started_at')} GROUP BY 1 ORDER BY 2 DESC`),
      this.rows(Prisma.sql`
        SELECT status, count(*)::int AS count FROM communication_logs l
        WHERE l.tenant_id = ${t}::uuid AND ${inRange(c, 'l.started_at')} GROUP BY 1 ORDER BY 2 DESC`),
      this.rows(Prisma.sql`
        SELECT call_type AS "callType", call_status AS "callStatus", count(*)::int AS count FROM outbound_call_logs o
        WHERE o.tenant_id = ${t}::uuid AND ${inRange(c, 'o.called_at')} GROUP BY 1, 2 ORDER BY 1, 3 DESC`),
      this.rows(Prisma.sql`
        SELECT type, call_status AS "callStatus", count(*)::int AS count FROM survey_call_logs s
        WHERE s.tenant_id = ${t}::uuid AND ${inRange(c, 's.called_at')} GROUP BY 1, 2 ORDER BY 1, 3 DESC`),
      this.rows(Prisma.sql`
        SELECT s.type, r.n::int AS question, round(avg(r.v), 2)::float AS average FROM survey_call_logs s, unnest(s.ratings) WITH ORDINALITY AS r(v, n)
        WHERE s.tenant_id = ${t}::uuid AND ${inRange(c, 's.called_at')} GROUP BY 1, 2 ORDER BY 1, 2`),
      this.rows(Prisma.sql`
        SELECT o.name AS category, count(*)::int AS count FROM customer_experience_logs x JOIN log_options o ON o.id = x.category_id
        WHERE x.tenant_id = ${t}::uuid AND ${inRange(c, 'x.occurred_at')} GROUP BY 1 ORDER BY 2 DESC`),
      readScope(this.prisma, user, 'NETWORK').then((scope) =>
        scope ? this.prisma.outage.count({ where: { tenantId: t, resolvedAt: null } }) : null,
      ),
    ]);
    // Collections trend only for roles that may see collections (BC officers, admins, viewers).
    const collections = (await readScope(this.prisma, user, 'COLLECTIONS'))
      ? await this.rows(Prisma.sql`
          SELECT ${day(c, 'p.collected_at')} AS day, sum(p.net_amount)::text AS net FROM payments p
          WHERE p.tenant_id = ${t}::uuid AND p.deleted_at IS NULL AND ${inRange(c, 'p.collected_at')} GROUP BY 1 ORDER BY 1`)
      : null;
    return { from: c.from, to: c.to, communication: { byChannel, byStatus }, outbound, surveys: { byStatus: surveys, ratings }, cx, openOutages, collections };
  }

  /** Warehouse Overview (0015): stock to reorder, where stock sits, usage in the period, and usage exceptions. */
  async warehouse(user: AuthUser, q: DashboardQuery) {
    const c = await this.context(user, q, 'WAREHOUSE');
    const t = c.tenantId;
    const seesUsage = !!(await readScope(this.prisma, user, 'USAGE'));
    const [lowStock, byLocation, usage, unreceivedPullOuts, swapsMissingProvenance] = await Promise.all([
      // Warehouse-type locations only: what the crews hold is already issued. ZERO needs a delivery not undone by a reversal.
      this.rows(Prisma.sql`
        WITH wh AS (
          SELECT b.material_id, sum(b.quantity)::int AS on_hand FROM stock_balances b
          JOIN stock_locations l ON l.id = b.location_id AND l.type = 'WAREHOUSE' WHERE b.tenant_id = ${t}::uuid GROUP BY 1),
        x AS (
          SELECT m.id, m.code, m.description, m.kind, m.reorder_level, CASE WHEN m.kind = 'REEL' THEN 'm' ELSE u.name::text END AS unit, coalesce(wh.on_hand, 0) AS on_hand,
            (coalesce(wh.on_hand, 0) = 0 AND EXISTS (
              SELECT 1 FROM stock_movements mv WHERE mv.material_id = m.id AND mv.type = 'DELIVERY'
                AND NOT EXISTS (SELECT 1 FROM delivery_reversals r WHERE r.delivery_id = mv.source_id))) AS zero,
            (m.reorder_level IS NOT NULL AND coalesce(wh.on_hand, 0) <= m.reorder_level) AS low
          FROM materials m JOIN units u ON u.id = m.unit_id LEFT JOIN wh ON wh.material_id = m.id
          WHERE m.tenant_id = ${t}::uuid AND m.is_active)
        SELECT id AS "materialId", code::text AS code, description, kind::text AS kind, unit, on_hand AS "onHand",
               reorder_level AS "reorderLevel", CASE WHEN zero THEN 'ZERO' ELSE 'LOW' END AS state
        FROM x WHERE zero OR low ORDER BY zero DESC, code`),
      this.rows(Prisma.sql`
        SELECT l.id AS "locationId", l.name::text AS name, l.type::text AS type, CASE WHEN m.kind = 'REEL' THEN 'm' ELSE u.name::text END AS unit,
               sum(b.quantity)::int AS quantity, count(*)::int AS materials
        FROM stock_balances b JOIN stock_locations l ON l.id = b.location_id
        JOIN materials m ON m.id = b.material_id JOIN units u ON u.id = m.unit_id
        WHERE b.tenant_id = ${t}::uuid AND b.quantity > 0 GROUP BY l.id, l.name, l.type, 4 ORDER BY l.name::text, 4`),
      seesUsage
        ? this.rows(Prisma.sql`
            SELECT m.id AS "materialId", l.id AS "locationId", m.code::text AS code, CASE WHEN m.kind = 'REEL' THEN 'm' ELSE u.name::text END AS unit,
                   coalesce((SELECT string_agg(cr.name::text, ', ' ORDER BY cr.name::text) FROM crews cr WHERE cr.stock_location_id = l.id), l.name::text) AS crew,
                   sum(-mv.quantity)::int AS used
            FROM stock_movements mv
            JOIN usages us ON us.id = mv.source_id AND us.reversed_at IS NULL
            JOIN stock_locations l ON l.id = mv.location_id
            JOIN materials m ON m.id = mv.material_id JOIN units u ON u.id = m.unit_id
            WHERE mv.tenant_id = ${t}::uuid AND mv.type = 'USAGE' AND mv.source_type = 'USAGE' AND ${inRange(c, 'mv.created_at')}
            GROUP BY m.id, m.code, m.kind, u.name, l.id, l.name ORDER BY m.code::text, 5`)
        : null,
      // Current state, not limited to the range.
      seesUsage
        ? this.rows(Prisma.sql`
            SELECT j.id AS "jobOrderId", j.jo_number AS "joNumber" FROM job_orders j
            LEFT JOIN modem_pull_outs p ON p.job_order_id = j.id
            WHERE j.tenant_id = ${t}::uuid AND j.type = 'MODEM_PULL_OUT' AND j.status = 'RESOLVED' AND j.deleted_at IS NULL AND p.serial_id IS NULL
            ORDER BY j.jo_number`)
        : null,
      seesUsage
        ? this.rows(Prisma.sql`
            SELECT DISTINCT us.id AS "usageId", j.id AS "jobOrderId", j.jo_number AS "joNumber", s.serial_no AS "serialNo"
            FROM stock_movements mv
            JOIN usages us ON us.id = mv.source_id AND us.reversed_at IS NULL
            JOIN job_orders j ON j.id = us.job_order_id AND j.deleted_at IS NULL
            LEFT JOIN serials s ON s.id = mv.serial_id
            WHERE mv.tenant_id = ${t}::uuid AND mv.type = 'PULL_OUT' AND mv.source_type = 'USAGE'
              AND (mv.serial_id IS NULL OR mv.previous_customer_id IS NULL)
            ORDER BY j.jo_number, us.id`)
        : null,
    ]);
    return {
      from: c.from,
      to: c.to,
      lowStock,
      byLocation,
      usage,
      exceptions: unreceivedPullOuts && swapsMissingProvenance ? { unreceivedPullOuts, swapsMissingProvenance } : null,
    };
  }

  private async context(user: AuthUser, q: DashboardQuery, module: Module): Promise<ReportContext> {
    const scope = await readScope(this.prisma, user, module);
    if (!scope) throw new ForbiddenException();
    if (q.to < q.from) throw new BadRequestException('to must not be before from');
    if ((Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 + 1 > 366) throw new BadRequestException('At most 366 days');
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantForCreate(user, q.tenantId) } });
    if (!tenant) throw new BadRequestException('Unknown tenant');
    return { tenantId: tenant.id, tz: tenant.timezone, from: q.from, to: q.to, agentId: scope === 'own' ? user.id : null };
  }

  private rows(sql: Prisma.Sql) {
    return this.prisma.$queryRaw<Record<string, unknown>[]>(sql);
  }
}
