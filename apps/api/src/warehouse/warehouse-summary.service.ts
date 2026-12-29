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
    const [rows, reels] = await Promise.all([
      this.serialCounts(scope.tenantId),
      this.prisma.reel.findMany({ where: { ...scope, deletedAt: null }, select: { totalMeters: true, remainingMeters: true, location: { select: { type: true } } } }),
    ]);
    const sum = (unit: string, status: string) => rows.filter((r) => r.unit === unit && r.status === status).reduce((t, r) => t + r.n, 0);
    return {
      serials: [...new Set(rows.map((r) => r.unit))].map((unit) => ({
        unit,
        inStock: sum(unit, 'GOOD'),
        installed: sum(unit, 'INSTALLED'),
        defective: sum(unit, 'DEFECTIVE'),
        pulledOut: sum(unit, 'PULLED_OUT'),
      })),
      // Reels are all metres, so the length sum is within one unit.
      reels: {
        count: reels.length,
        metersLeft: reels.reduce((t, r) => t + r.remainingMeters, 0),
        nearlyEmpty: reels.filter((r) => r.remainingMeters * 10 < r.totalMeters).length,
        onCrews: reels.filter((r) => r.location.type === 'CREW').length,
      },
    };
  }

  async deliveries(user: AuthUser, tenantId?: string): Promise<DeliveriesSummary> {
    const scope = tenantRead(user, tenantId);
    const month = await monthBounds(this.prisma, scope.tenantId);
    const rows = await this.prisma.delivery.findMany({
      where: { ...scope, deliveryDate: { gte: new Date(month.startDay), lt: new Date(month.endDay) } },
      select: { id: true, reversal: { select: { id: true } } },
    });
    const live = rows.filter((r) => !r.reversal);
    const documented = new Set(
      (await this.prisma.file.findMany({
        where: { ...scope, ownerType: 'DELIVERY', ownerId: { in: live.map((r) => r.id) }, deletedAt: null },
        select: { ownerId: true },
      })).map((f) => f.ownerId),
    );
    return {
      thisMonth: rows.length,
      received: live.length,
      reversed: rows.length - live.length,
      withoutDocuments: live.filter((r) => !documented.has(r.id)).length,
    };
  }

  async transfers(user: AuthUser, tenantId?: string): Promise<TransfersSummary> {
    const scope = tenantRead(user, tenantId);
    const { start, end } = await monthBounds(this.prisma, scope.tenantId);
    const transfers = await this.prisma.transfer.findMany({
      where: { ...scope, createdAt: { gte: start, lt: end } },
      select: { fromLocation: { select: { type: true } }, toLocation: { select: { type: true } } },
    });
    const moved = await this.prisma.stockMovement.count({ where: { ...scope, type: 'TRANSFER_OUT', sourceType: 'TRANSFER', createdAt: { gte: start, lt: end } } });
    return {
      thisMonth: transfers.length,
      moved,
      toCrews: transfers.filter((t) => t.toLocation.type === 'CREW').length,
      betweenWarehouses: transfers.filter((t) => t.fromLocation.type === 'WAREHOUSE' && t.toLocation.type === 'WAREHOUSE').length,
    };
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
    const usages = await this.prisma.usage.findMany({
      where: { ...scope, createdAt: { gte: start, lt: end } },
      select: { id: true, reversedAt: true, jobOrder: { select: { customerId: true } } },
    });
    const live = usages.filter((u) => !u.reversedAt);
    const lines = await this.prisma.stockMovement.findMany({
      where: { ...scope, sourceType: 'USAGE', type: 'USAGE', sourceId: { in: live.map((u) => u.id) } },
      select: { materialId: true },
      distinct: ['materialId'],
    });
    return {
      thisMonth: usages.length,
      materialsUsed: lines.length,
      customersServed: new Set(live.map((u) => u.jobOrder.customerId)).size,
      undone: usages.length - live.length,
    };
  }

  async recoveries(user: AuthUser, tenantId?: string): Promise<RecoveriesSummary> {
    const scope = tenantRead(user, tenantId);
    const { start, end } = await monthBounds(this.prisma, scope.tenantId);
    const rows = await this.prisma.terminatedSubscriberRecovery.findMany({
      where: { ...scope, pulledOutAt: { gte: start, lt: end } },
      select: { customerId: true, serial: { select: { status: true } } },
    });
    return {
      thisMonth: rows.length,
      backInStock: rows.filter((r) => r.serial.status === 'GOOD').length,
      defective: rows.filter((r) => r.serial.status === 'DEFECTIVE').length,
      customers: new Set(rows.map((r) => r.customerId)).size,
    };
  }
}
