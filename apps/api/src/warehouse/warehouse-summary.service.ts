import { Injectable } from '@nestjs/common';
import type {
  DeliveriesSummary,
  MovementsSummary,
  RecoveriesSummary,
  SerialsReelsSummary,
  StockSummary,
  TransfersSummary,
  UsageSummary,
} from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { monthBounds } from '../common/period.js';
import { tenantRead } from '../common/tenant-scope.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

interface SerialCount {
  unit: string;
  status: string;
  location: string | null;
  n: number;
}

/**
 * KPI-strip numbers for the warehouse pages (all tenant-scoped through `tenantRead`). Counts, or sums within one unit:
 * serial figures come one line per unit of measure, movement figures are line counts, never summed quantities.
 */
@Injectable()
export class WarehouseSummaryService {
  constructor(private readonly prisma: PrismaService) {}

  /** Live serials of serialized materials by unit, status and location type. */
  private serialCounts(tenantId: string) {
    return this.prisma.$queryRaw<SerialCount[]>(Prisma.sql`
      SELECT u.name::text AS unit, s.status::text AS status, l.type::text AS location, count(*)::int AS n
      FROM serials s
      JOIN materials m ON m.id = s.material_id
      JOIN units u ON u.id = m.unit_id
      LEFT JOIN stock_locations l ON l.id = s.location_id
      WHERE s.tenant_id = ${tenantId}::uuid AND s.deleted_at IS NULL AND m.kind = 'SERIALIZED'
      GROUP BY 1, 2, 3 ORDER BY 1`);
  }

  async stock(user: AuthUser, tenantId?: string): Promise<StockSummary> {
    const rows = await this.serialCounts(tenantRead(user, tenantId).tenantId);
    const units = [...new Set(rows.map((r) => r.unit))];
    const sum = (unit: string, f: (r: SerialCount) => boolean) => rows.filter((r) => r.unit === unit && f(r)).reduce((t, r) => t + r.n, 0);
    return {
      units: units.map((unit) => ({
        unit,
        inWarehouses: sum(unit, (r) => r.status === 'GOOD' && r.location === 'WAREHOUSE'),
        withCrews: sum(unit, (r) => r.status === 'GOOD' && r.location === 'CREW'),
        defective: sum(unit, (r) => r.status === 'DEFECTIVE'),
        pulledOut: sum(unit, (r) => r.status === 'PULLED_OUT'),
      })),
    };
  }

  async serialsReels(user: AuthUser, tenantId?: string): Promise<SerialsReelsSummary> {
    const scope = tenantRead(user, tenantId);
    const [rows, [r]] = await Promise.all([
      this.serialCounts(scope.tenantId),
      // Reels are all metres, so the length sum is within one unit.
      this.prisma.$queryRaw<{ count: number; left: number; nearly: number; crews: number }[]>(Prisma.sql`
        SELECT count(*)::int AS count, COALESCE(sum(r.remaining_meters), 0)::int AS left,
               (count(*) FILTER (WHERE r.remaining_meters * 10 < r.total_meters))::int AS nearly,
               (count(*) FILTER (WHERE l.type = 'CREW'))::int AS crews
        FROM reels r JOIN stock_locations l ON l.id = r.location_id
        WHERE r.tenant_id = ${scope.tenantId}::uuid AND r.deleted_at IS NULL`),
    ]);
    const sum = (unit: string, status: string) => rows.filter((x) => x.unit === unit && x.status === status).reduce((t, x) => t + x.n, 0);
    return {
      serials: [...new Set(rows.map((x) => x.unit))].map((unit) => ({
        unit,
        inStock: sum(unit, 'GOOD'),
        installed: sum(unit, 'INSTALLED'),
        defective: sum(unit, 'DEFECTIVE'),
        pulledOut: sum(unit, 'PULLED_OUT'),
      })),
      reels: { count: r.count, metersLeft: r.left, nearlyEmpty: r.nearly, onCrews: r.crews },
    };
  }

  async deliveries(user: AuthUser, tenantId?: string): Promise<DeliveriesSummary> {
    const scope = tenantRead(user, tenantId);
    const m = await monthBounds(this.prisma, scope.tenantId);
    const [r] = await this.prisma.$queryRaw<{ total: number; reversed: number; nodocs: number }[]>(Prisma.sql`
      SELECT count(*)::int AS total,
             (count(*) FILTER (WHERE rv.id IS NOT NULL))::int AS reversed,
             (count(*) FILTER (WHERE rv.id IS NULL AND NOT EXISTS (
                SELECT 1 FROM files f WHERE f.owner_type = 'DELIVERY' AND f.owner_id = d.id AND f.deleted_at IS NULL)))::int AS nodocs
      FROM deliveries d LEFT JOIN delivery_reversals rv ON rv.delivery_id = d.id
      WHERE d.tenant_id = ${scope.tenantId}::uuid AND d.delivery_date >= ${m.startDay}::date AND d.delivery_date < ${m.endDay}::date`);
    return { thisMonth: r.total, received: r.total - r.reversed, reversed: r.reversed, withoutDocuments: r.nodocs };
  }

  async transfers(user: AuthUser, tenantId?: string): Promise<TransfersSummary> {
    const scope = tenantRead(user, tenantId);
    const { start, end } = await monthBounds(this.prisma, scope.tenantId);
    const [[t], [l]] = await Promise.all([
      this.prisma.$queryRaw<{ total: number; crews: number; between: number }[]>(Prisma.sql`
        SELECT count(*)::int AS total,
               (count(*) FILTER (WHERE tl.type = 'CREW'))::int AS crews,
               (count(*) FILTER (WHERE fl.type = 'WAREHOUSE' AND tl.type = 'WAREHOUSE'))::int AS between
        FROM transfers t
        JOIN stock_locations fl ON fl.id = t.from_location_id
        JOIN stock_locations tl ON tl.id = t.to_location_id
        WHERE t.tenant_id = ${scope.tenantId}::uuid AND t.created_at >= ${start} AND t.created_at < ${end}`),
      // Lines of this month's transfers (joined on the document, so both numbers agree at a month edge).
      this.prisma.$queryRaw<{ moved: number }[]>(Prisma.sql`
        SELECT count(*)::int AS moved
        FROM stock_movements m JOIN transfers t ON t.id = m.source_id
        WHERE m.type = 'TRANSFER_OUT' AND m.source_type = 'TRANSFER'
          AND t.tenant_id = ${scope.tenantId}::uuid AND t.created_at >= ${start} AND t.created_at < ${end}`),
    ]);
    return { thisMonth: t.total, moved: l.moved, toCrews: t.crews, betweenWarehouses: t.between };
  }

  async movements(user: AuthUser, tenantId?: string): Promise<MovementsSummary> {
    const scope = tenantRead(user, tenantId);
    const { start, end } = await monthBounds(this.prisma, scope.tenantId);
    const groups = await this.prisma.stockMovement.groupBy({ by: ['type'], where: { ...scope, createdAt: { gte: start, lt: end } }, _count: { _all: true } });
    const n = (type: string) => groups.find((g) => g.type === type)?._count._all ?? 0;
    return { received: n('DELIVERY'), used: n('USAGE'), transferred: n('TRANSFER_OUT'), adjusted: n('ADJUSTMENT') };
  }

  async usage(user: AuthUser, tenantId?: string): Promise<UsageSummary> {
    const scope = tenantRead(user, tenantId);
    const { start, end } = await monthBounds(this.prisma, scope.tenantId);
    const [[u], [m]] = await Promise.all([
      this.prisma.$queryRaw<{ total: number; undone: number; customers: number }[]>(Prisma.sql`
        SELECT count(*)::int AS total, (count(*) FILTER (WHERE u.reversed_at IS NOT NULL))::int AS undone,
               (count(DISTINCT j.customer_id) FILTER (WHERE u.reversed_at IS NULL))::int AS customers
        FROM usages u JOIN job_orders j ON j.id = u.job_order_id
        WHERE u.tenant_id = ${scope.tenantId}::uuid AND u.created_at >= ${start} AND u.created_at < ${end}`),
      this.prisma.$queryRaw<{ materials: number }[]>(Prisma.sql`
        SELECT count(DISTINCT m.material_id)::int AS materials
        FROM stock_movements m JOIN usages u ON u.id = m.source_id
        WHERE m.source_type = 'USAGE' AND m.type = 'USAGE' AND u.reversed_at IS NULL
          AND u.tenant_id = ${scope.tenantId}::uuid AND u.created_at >= ${start} AND u.created_at < ${end}`),
    ]);
    return { thisMonth: u.total, materialsUsed: m.materials, customersServed: u.customers, undone: u.undone };
  }

  async recoveries(user: AuthUser, tenantId?: string): Promise<RecoveriesSummary> {
    const scope = tenantRead(user, tenantId);
    const { start, end } = await monthBounds(this.prisma, scope.tenantId);
    const [r] = await this.prisma.$queryRaw<{ total: number; good: number; defective: number; customers: number }[]>(Prisma.sql`
      SELECT count(*)::int AS total, (count(*) FILTER (WHERE s.status = 'GOOD'))::int AS good,
             (count(*) FILTER (WHERE s.status = 'DEFECTIVE'))::int AS defective, count(DISTINCT r.customer_id)::int AS customers
      FROM terminated_subscriber_recoveries r JOIN serials s ON s.id = r.serial_id
      WHERE r.tenant_id = ${scope.tenantId}::uuid AND r.pulled_out_at >= ${start} AND r.pulled_out_at < ${end}`);
    return { thisMonth: r.total, backInStock: r.good, defective: r.defective, customers: r.customers };
  }
}
