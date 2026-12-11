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
