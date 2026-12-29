/// <reference types="multer" />
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { USAGE_STATUSES, type AdjustmentKind, type DeliveryReversalBlock, type TransferRejection, type WriteOffReason } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { audit } from '../common/audit.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { tenantForCreate, tenantRead, tenantWhere } from '../common/tenant-scope.js';
import { FilesService } from '../files/files.service.js';
import type { Material, Prisma } from '../generated/prisma/client.js';
import { JobOrdersService } from '../job-orders/job-orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { move } from './stock.js';

const NAME = { select: { firstName: true, lastName: true } } as const;
const USAGE_INCLUDE = {
  jobOrder: { select: { id: true, joNumber: true, type: true, customer: { select: { firstName: true, lastName: true, accountNumber: true } } } },
  location: { select: { name: true } },
  createdBy: NAME,
  reversedBy: NAME,
} as const;
import type {
  CreateAdjustmentDto,
  CreateDeliveryDto,
  CreateRecoveryDto,
  CreateTransferDto,
  CreateUsageDto,
  MovementsQuery,
  StockMovementsQuery,
  ReceivePullOutDto,
  RecoveryLookupQuery,
  RecoverySerialLookupDto,
  SerialLookupDto,
  SerialsQuery,
  StockQuery,
  TransfersQuery,
  UpdateSerialDto,
  UsagesQuery,
} from './warehouse.dto.js';

/** 0002/Inventory W7: materials are encoded once the field work is done. */
const DEFAULT_REEL_METERS = 2000;
// Documents can carry thousands of serials; each is a few statements.
type Row = { id: string; serialNo?: string; reelNo?: string; status?: string; locationId: string | null };
const LONG_TX = { timeout: 60_000 };
const INTERNAL_MOVEMENT_FIELDS = { previousCustomerId: true, previousJobOrderId: true } as const;
/** 0015: the fields each adjustment kind takes; any other field is a 400. */
const ADJUSTMENT_FIELDS: Record<AdjustmentKind, { required: (keyof CreateAdjustmentDto)[]; optional?: (keyof CreateAdjustmentDto)[] }> = {
  COUNT: { required: ['materialId', 'locationId', 'quantityDelta'] },
  SERIAL_WRITE_OFF: { required: ['serialId', 'reasonCode'] },
  SERIAL_FOUND: { required: ['materialId', 'locationId', 'serialNo'], optional: ['macAddress'] },
  REEL_SET: { required: ['reelId', 'meters', 'expectedMeters'] },
  SERIAL_RESTORE: { required: ['serialId'] },
};
const LINKED_SERIAL = 'This serial is linked to a job order or pull-out record, which keeps its own copy of the number. Correct the serial on that record instead.';

@Injectable()
export class WarehouseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobOrders: JobOrdersService,
    private readonly files: FilesService,
  ) {}

  /** Stock in from a supplier, into a WAREHOUSE location. Creates the serials and reels it brings. */
  async deliver(user: AuthUser, dto: CreateDeliveryDto) {
    const tenantId = tenantForCreate(user, dto.tenantId);
    const location = await this.location(tenantId, dto.locationId);
    if (location.type !== 'WAREHOUSE') throw new BadRequestException('Deliveries go into a WAREHOUSE location');
    const materials = await this.materials(tenantId, dto.items.map((i) => i.materialId));

    try {
      return await this.prisma.$transaction(async (tx) => {
        const { items, tenantId: _, ...header } = dto;
        const delivery = await tx.delivery.create({
          data: { ...header, deliveryDate: new Date(dto.deliveryDate), tenantId, createdById: user.id, updatedById: user.id },
        });
        const base = { tenantId, locationId: location.id, type: 'DELIVERY' as const, sourceType: 'DELIVERY' as const, sourceId: delivery.id, actorId: user.id };
        for (const item of items) {
          const material = materials.get(item.materialId)!;
          const audit = { tenantId, materialId: material.id, createdById: user.id, updatedById: user.id };
          if (material.kind === 'SERIALIZED') {
            const serials = this.need(item.serials, material, 'serials');
            for (const s of serials) {
              const serial = await tx.serial.create({ data: { ...audit, ...s, status: 'GOOD', locationId: location.id } });
              await move(tx, { ...base, materialId: material.id, quantity: 1, serialId: serial.id });
            }
          } else if (material.kind === 'REEL') {
            for (const r of this.need(item.reels, material, 'reels')) {
              const meters = r.meters ?? DEFAULT_REEL_METERS;
              const reel = await tx.reel.create({
                data: { ...audit, reelNo: r.reelNo, serialNo: r.serialNo, totalMeters: meters, remainingMeters: meters, locationId: location.id },
              });
              await move(tx, { ...base, materialId: material.id, quantity: meters, reelId: reel.id });
            }
          } else {
            await move(tx, { ...base, materialId: material.id, quantity: this.need(item.quantity, material, 'quantity') });
          }
        }
        return delivery;
      }, LONG_TX);
    } catch (e) {
      rethrowUniqueViolation(e, 'A serial, MAC address or reel number already exists');
    }
  }

  /** Moves stock between two locations of the tenant. Serials and reels move as themselves. */
  async transfer(user: AuthUser, dto: CreateTransferDto) {
    if (dto.fromLocationId === dto.toLocationId) throw new BadRequestException('From and to must differ');
    const from = await this.location(null, dto.fromLocationId, user);
    const to = await this.location(from.tenantId, dto.toLocationId);
    const tenantId = from.tenantId;
    const materials = await this.materials(tenantId, dto.items.map((i) => i.materialId));

    return this.prisma.$transaction(async (tx) => {
      // Resolve serials and reels (by id or number) first, so one 409 lists every bad entry of the request.
      const rejected: TransferRejection[] = [];
      const resolved = new Map<(typeof dto.items)[number], { id: string; value: string }[]>();
      for (const item of dto.items) {
        const material = materials.get(item.materialId)!;
        if (material.kind !== 'SERIALIZED' && material.kind !== 'REEL') continue;
        const serial = material.kind === 'SERIALIZED';
        const [ids, nos] = serial ? [item.serialIds, item.serialNos] : [item.reelIds, item.reelNos];
        if (ids && nos) throw new BadRequestException(`${material.code}: send ${serial ? 'serialIds or serialNos' : 'reelIds or reelNos'}, not both`);
        const values = this.need(nos ?? ids, material, serial ? 'serialIds or serialNos' : 'reelIds or reelNos');
        // serial_no and reel_no are citext: match and de-duplicate case-insensitively.
        if (nos && new Set(nos.map((n) => n.toLowerCase())).size !== nos.length) throw new BadRequestException(`${material.code}: duplicate numbers`);
        const key = nos ? (serial ? 'serialNo' : 'reelNo') : 'id';
        const where = { tenantId, materialId: material.id, deletedAt: null, [key]: { in: values } };
        const rows: Row[] = serial
          ? await tx.serial.findMany({ where, select: { id: true, serialNo: true, status: true, locationId: true } })
          : await tx.reel.findMany({ where, select: { id: true, reelNo: true, locationId: true } });
        const found = new Map(rows.map((r) => [(key === 'id' ? r.id : (r.serialNo ?? r.reelNo)!).toLowerCase(), r]));
        rejected.push(...this.classify(values.map((value) => ({ value, row: found.get(value.toLowerCase()) })), from.id));
        resolved.set(item, values.flatMap((value) => (found.has(value.toLowerCase()) ? [{ id: found.get(value.toLowerCase())!.id, value }] : [])));
      }
      if (rejected.length) throw this.notInStock(rejected);

      const transfer = await tx.transfer.create({
        data: { tenantId, fromLocationId: from.id, toLocationId: to.id, remarks: dto.remarks, createdById: user.id, updatedById: user.id },
      });
      const out = { tenantId, type: 'TRANSFER_OUT' as const, locationId: from.id, sourceType: 'TRANSFER' as const, sourceId: transfer.id, actorId: user.id };
      const into = { ...out, type: 'TRANSFER_IN' as const, locationId: to.id };
      for (const item of dto.items) {
        const material = materials.get(item.materialId)!;
        if (material.kind === 'SERIALIZED') {
          const entries = resolved.get(item)!;
          const ids = entries.map((e) => e.id);
          const moved = await tx.serial.updateManyAndReturn({
            where: { id: { in: ids }, tenantId, materialId: material.id, status: 'GOOD', locationId: from.id, deletedAt: null },
            data: { locationId: to.id, updatedById: user.id },
            select: { id: true },
          });
          if (moved.length !== ids.length) {
            // Only the ids that did not move; the moved ones now sit at the destination.
            const done = new Set(moved.map((m) => m.id));
            const left = entries.filter((e) => !done.has(e.id));
            const now = new Map((await tx.serial.findMany({ where: { id: { in: left.map((e) => e.id) }, deletedAt: null }, select: { id: true, status: true, locationId: true } })).map((r) => [r.id, r]));
            const bad = this.classify(left.map((e) => ({ value: e.value, row: now.get(e.id) })), from.id);
            throw this.notInStock(bad.length ? bad : left.map((e) => ({ value: e.value, reason: 'NOT_GOOD' as const })));
          }
          for (const serialId of ids) {
            await move(tx, { ...out, materialId: material.id, quantity: -1, serialId });
            await move(tx, { ...into, materialId: material.id, quantity: 1, serialId });
          }
        } else if (material.kind === 'REEL') {
          for (const { id: reelId, value } of resolved.get(item)!) {
            const { count } = await tx.reel.updateMany({
              where: { id: reelId, tenantId, materialId: material.id, locationId: from.id, deletedAt: null },
              data: { locationId: to.id, updatedById: user.id },
            });
            if (count !== 1) {
              const row = await tx.reel.findFirst({ where: { id: reelId, deletedAt: null }, select: { locationId: true } });
              throw this.notInStock(this.classify([{ value, row: row ?? undefined }], from.id));
            }
            const { remainingMeters } = await tx.reel.findUniqueOrThrow({ where: { id: reelId } });
            await move(tx, { ...out, materialId: material.id, quantity: -remainingMeters, reelId });
            await move(tx, { ...into, materialId: material.id, quantity: remainingMeters, reelId });
          }
        } else {
          const quantity = this.need(item.quantity, material, 'quantity');
          await move(tx, { ...out, materialId: material.id, quantity: -quantity });
          await move(tx, { ...into, materialId: material.id, quantity });
        }
      }
      return transfer;
    }, LONG_TX);
  }

  /**
   * Materials used on a job order (Inventory W7), drawn from the crew's location with stock checks and locks
   * (legacy had neither, P1-10). One live usage per JO; sets materials_encoded_at (replaces system_status Done).
   */
  async encodeUsage(user: AuthUser, jobOrderId: string, dto: CreateUsageDto) {
    const jo = await this.jobOrders.get(user, jobOrderId);
    if (!(USAGE_STATUSES as readonly string[]).includes(jo.status)) throw new ConflictException(`Materials are encoded after FOC installed, activated or resolved, not ${jo.status}`);
    const locationId = dto.locationId ?? (await this.crewLocation(jobOrderId));
    if (!locationId) throw new BadRequestException('locationId is required: the dispatched crew has no stock location');
    const location = await this.location(jo.tenantId, locationId);
    const materials = await this.materials(jo.tenantId, dto.items.map((i) => i.materialId));
    const oldSerialIds = new Set(dto.items.flatMap(({ oldSerialId }) => oldSerialId ? [oldSerialId.toLowerCase()] : []));
    if (dto.items.some(({ materialId, serialId }) =>
      serialId && materials.get(materialId)?.kind === 'SERIALIZED' && oldSerialIds.has(serialId.toLowerCase()),
    )) throw new BadRequestException('A serial cannot be installed and replaced in the same usage');

    try {
      return await this.prisma.$transaction(async (tx) => {
        const usage = await tx.usage.create({
          data: { tenantId: jo.tenantId, jobOrderId, locationId: location.id, remarks: dto.remarks, createdById: user.id, updatedById: user.id },
        });
        const base = { tenantId: jo.tenantId, locationId: location.id, sourceType: 'USAGE' as const, sourceId: usage.id, actorId: user.id };
        // 0008: the JO's serial text becomes a link once the matching unit is installed.
        const links: { modemSerialId?: string; bundleBoxSerialId?: string } = {};
        const same = (a: string | null, b: string) => !!a && a.trim().toLowerCase() === b.toLowerCase();
        for (const item of dto.items) {
          const material = materials.get(item.materialId)!;
          // Read the installation before drawing stock, which can wait on another swap's balance lock.
          const installation = item.oldSerialId
            ? { id: item.oldSerialId, tenantId: jo.tenantId, status: 'INSTALLED', customerId: jo.customerId } as const
            : undefined;
          const old = installation && await tx.serial.findUnique({ where: installation });
          if (installation && !old) throw new BadRequestException('The old serial is not installed at this customer');
          if (material.kind === 'SERIALIZED') {
            const serialId = this.need(item.serialId, material, 'serialId');
            const { count } = await tx.serial.updateMany({
              where: { id: serialId, tenantId: jo.tenantId, materialId: material.id, status: 'GOOD', locationId: location.id, deletedAt: null },
              data: { status: 'INSTALLED', locationId: null, customerId: jo.customerId, jobOrderId, updatedById: user.id },
            });
            if (count !== 1) throw new ConflictException(`The ${material.code} serial is not in stock at ${location.name}`);
            await move(tx, { ...base, type: 'USAGE', materialId: material.id, quantity: -1, serialId });
            const { serialNo } = await tx.serial.findUniqueOrThrow({ where: { id: serialId } });
            if (same(jo.modemSerialNumber, serialNo)) links.modemSerialId = serialId;
            if (same(jo.bundleBoxSerialNumber, serialNo)) links.bundleBoxSerialId = serialId;
          } else if (material.kind === 'REEL') {
            const reelId = this.need(item.reelId, material, 'reelId');
            const meters = this.need(item.meters, material, 'meters');
            const { count } = await tx.reel.updateMany({
              where: { id: reelId, tenantId: jo.tenantId, materialId: material.id, locationId: location.id, deletedAt: null, remainingMeters: { gte: meters } },
              data: { remainingMeters: { decrement: meters }, updatedById: user.id },
            });
            if (count !== 1) throw new ConflictException(`The ${material.code} reel is not at ${location.name} or has less than ${meters} m left`);
            await move(tx, { ...base, type: 'USAGE', materialId: material.id, quantity: -meters, reelId });
          } else {
            await move(tx, { ...base, type: 'USAGE', materialId: material.id, quantity: -this.need(item.quantity, material, 'quantity') });
          }

          if (installation && old) {
            const replaced = await tx.serial.updateMany({
              where: { ...installation, jobOrderId: old.jobOrderId, updatedAt: old.updatedAt },
              data: { status: 'DEFECTIVE', locationId: location.id, customerId: null, jobOrderId: null, updatedById: user.id },
            });
            if (replaced.count !== 1) throw new ConflictException('The old serial installation changed meanwhile; reload and retry');
            // The zero movement records the prior assignment without changing usable stock.
            await move(tx, {
              ...base, type: 'PULL_OUT', materialId: old.materialId, quantity: 0, serialId: old.id,
              previousCustomerId: installation.customerId, previousJobOrderId: old.jobOrderId,
            });
          }
        }
        await tx.jobOrder.update({ where: { id: jobOrderId }, data: { ...links, materialsEncodedAt: new Date(), updatedById: user.id } });
        return usage;
      }, LONG_TX);
    } catch (e) {
      rethrowUniqueViolation(e, 'Materials are already encoded for this job order; reverse the usage first');
    }
  }

  /** Every usage of one job order, oldest first, in the same shape as `usages`. */
  async usage(user: AuthUser, jobOrderId: string) {
    await this.jobOrders.get(user, jobOrderId);
    return this.withLines(await this.prisma.usage.findMany({ where: { jobOrderId }, include: USAGE_INCLUDE, orderBy: { id: 'asc' } }));
  }

  /** Encoded materials across job orders, newest first; from/to are tenant-local days. */
  async usages(user: AuthUser, q: UsagesQuery) {
    const scope = tenantRead(user, q.tenantId);
    const where: Prisma.UsageWhereInput[] = [scope];
    if (!q.includeReversed) where.push({ reversedAt: null });
    if (q.locationId) where.push({ locationId: q.locationId });
    if (q.after) where.push({ id: { lt: q.after } });
    if (q.from || q.to) {
      const [start, end] = await Promise.all([
        q.from ? this.localMidnight(scope.tenantId, q.from, 0) : undefined,
        q.to ? this.localMidnight(scope.tenantId, q.to, 1) : undefined,
      ]);
      where.push({ createdAt: { gte: start, lt: end } });
    }
    const lineOf = (extra: Prisma.StockMovementWhereInput) =>
      this.prisma.stockMovement
        .findMany({ where: { ...scope, sourceType: 'USAGE', type: { in: ['USAGE', 'PULL_OUT'] }, ...extra }, select: { sourceId: true } })
        .then((r) => [...new Set(r.map((m) => m.sourceId))]);
    // shortcut: loads every usage id that used the material; move to an EXISTS subquery when usage volume grows
    if (q.materialId) where.push({ id: { in: await lineOf({ materialId: q.materialId }) } });
    if (q.q) {
      where.push({
        OR: [
          { jobOrder: { joNumber: { contains: q.q, mode: 'insensitive' } } },
          { id: { in: await lineOf({ serial: { serialNo: { equals: q.q, mode: 'insensitive' } } }) } },
        ],
      });
    }
    const usages = await this.prisma.usage.findMany({ where: { AND: where }, include: USAGE_INCLUDE, orderBy: { id: 'desc' }, take: Math.min(q.limit ?? 25, 200) });
    return this.withLines(usages);
  }

  /** A usage with its stock lines: USAGE out, PULL_OUT for a replaced modem. */
  private async withLines(usages: Prisma.UsageGetPayload<{ include: typeof USAGE_INCLUDE }>[]) {
    const movements = await this.prisma.stockMovement.findMany({
      where: { sourceType: 'USAGE', sourceId: { in: usages.map((u) => u.id) }, type: { in: ['USAGE', 'PULL_OUT'] } },
      include: {
        material: { select: { code: true, description: true, unit: { select: { name: true } } } },
        serial: { select: { serialNo: true } },
        reel: { select: { reelNo: true } },
      },
      orderBy: { id: 'asc' },
    });
    return usages.map((u) => ({
      id: u.id,
      createdAt: u.createdAt,
      remarks: u.remarks,
      reversedAt: u.reversedAt,
      reversalReason: u.reversalReason,
      jobOrder: u.jobOrder,
      location: u.location,
      createdBy: u.createdBy,
      reversedBy: u.reversedBy,
      lines: movements
        .filter((m) => m.sourceId === u.id)
        .map((m) => ({ id: m.id, type: m.type, quantity: m.quantity, material: m.material, serial: m.serial, reel: m.reel })),
    }));
  }

  private async localMidnight(tenantId: string, day: string, plusDays: number) {
    const [r] = await this.prisma.$queryRaw<{ t: Date }[]>`
      SELECT ((${day}::date + ${plusDays}::int)::timestamp AT TIME ZONE t.timezone) AS t FROM tenants t WHERE t.id = ${tenantId}::uuid`;
    return r?.t;
  }

  /** Undoes the live usage with reversal movements (never a delete) and frees the JO for a new encoding. */
  async reverseUsage(user: AuthUser, jobOrderId: string, reason: string, usageId?: string) {
    const jo = await this.jobOrders.get(user, jobOrderId);
    return this.prisma.$transaction(async (tx) => {
      const usage = await tx.usage.findFirst({ where: { jobOrderId, reversedAt: null } });
      if (!usage) throw new NotFoundException('No encoded materials to reverse');
      if (usageId && usage.id !== usageId) throw new ConflictException('The usage changed meanwhile; reload and retry');
      const { count } = await tx.usage.updateMany({
        where: { id: usage.id, reversedAt: null },
        data: { reversedAt: new Date(), reversedById: user.id, reversalReason: reason, updatedById: user.id },
      });
      if (count === 0) throw new ConflictException('The usage changed meanwhile; reload and retry');

      const base = { tenantId: jo.tenantId, sourceType: 'USAGE' as const, sourceId: usage.id, actorId: user.id };
      const lines = await tx.stockMovement.findMany({ where: { sourceType: 'USAGE', sourceId: usage.id }, orderBy: { id: 'asc' } });
      // Metres this usage took per reel, so the refusal can name the highest value a reel may be set to.
      const usedByReel = new Map<string, number>();
      for (const m of lines) if (m.type === 'USAGE' && m.reelId) usedByReel.set(m.reelId, (usedByReel.get(m.reelId) ?? 0) - m.quantity);
      for (const m of lines) {
        if (m.type === 'USAGE') {
          if (m.serialId) {
            const done = await tx.serial.updateMany({
              where: { id: m.serialId, status: 'INSTALLED', jobOrderId },
              data: { status: 'GOOD', locationId: m.locationId, customerId: null, jobOrderId: null, updatedById: user.id },
            });
            if (done.count !== 1) throw new ConflictException('An installed serial has changed since; reverse by hand');
          }
          if (m.reelId) {
            // A reel set up since the usage can't take the meters back: refuse cleanly rather than trip the length CHECK.
            const [r] = await tx.$queryRaw<{ reel_no: string; remaining_meters: number; total_meters: number }[]>`
              SELECT reel_no, remaining_meters, total_meters FROM reels WHERE id = ${m.reelId}::uuid FOR UPDATE`;
            if (r && r.remaining_meters - m.quantity > r.total_meters) {
              throw new ConflictException(`Reel ${r.reel_no} has ${r.remaining_meters} of ${r.total_meters} m; undoing ${-m.quantity} m would exceed its length. If its meters were already corrected, set it to at most ${Math.max(0, r.total_meters - (usedByReel.get(m.reelId) ?? 0))} m first, then undo the usage.`);
            }
            const restored = await tx.reel.updateMany({
              where: { id: m.reelId, tenantId: jo.tenantId, materialId: m.materialId, locationId: m.locationId },
              data: { remainingMeters: { increment: -m.quantity }, updatedById: user.id },
            });
            if (restored.count !== 1) throw new ConflictException('A reel has moved since usage was encoded. Transfer it back to the usage location before reversing.');
          }
          await move(tx, { ...base, type: 'USAGE_REVERSAL', materialId: m.materialId, locationId: m.locationId, quantity: -m.quantity, serialId: m.serialId ?? undefined, reelId: m.reelId ?? undefined });
        } else if (m.type === 'PULL_OUT') {
          if (!m.serialId || !m.previousCustomerId) {
            throw new ConflictException('This swap is missing the previous installation or serial; reconcile the assignment before reversing');
          }
          const back = await tx.serial.updateMany({
            where: { id: m.serialId, tenantId: jo.tenantId, status: 'DEFECTIVE', locationId: m.locationId },
            data: { status: 'INSTALLED', locationId: null, customerId: m.previousCustomerId, jobOrderId: m.previousJobOrderId, updatedById: user.id },
          });
          if (back.count !== 1) throw new ConflictException('A returned serial has moved since; reverse by hand');
          await move(tx, { ...base, type: 'USAGE_REVERSAL', materialId: m.materialId, locationId: m.locationId, quantity: 0, serialId: m.serialId });
        }
      }
      await tx.jobOrder.update({ where: { id: jobOrderId }, data: { materialsEncodedAt: null, modemSerialId: null, bundleBoxSerialId: null, updatedById: user.id } });
      return tx.usage.findUniqueOrThrow({ where: { id: usage.id } });
    }, LONG_TX);
  }

  /**
   * The unit a MODEM_PULL_OUT crew brought back (Inventory W8): INSTALLED at the customer → PULLED_OUT at a location.
   * Not usable stock, so no balance change; the zero movement keeps the trace. Marks the JO's materials as encoded.
   */
  async receivePullOut(user: AuthUser, jobOrderId: string, dto: ReceivePullOutDto) {
    const jo = await this.jobOrders.get(user, jobOrderId);
    if (jo.type !== 'MODEM_PULL_OUT') throw new ConflictException('Only a MODEM_PULL_OUT job order brings a unit back');
    if (jo.status !== 'RESOLVED') throw new ConflictException('The pull-out job order must be RESOLVED first');
    const location = await this.location(jo.tenantId, dto.locationId);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const record = await tx.modemPullOut.upsert({
          where: { jobOrderId },
          create: { tenantId: jo.tenantId, jobOrderId, createdById: user.id, updatedById: user.id },
          update: {},
        });
        if (record.serialId) throw new ConflictException('The unit of this pull-out was already received');
        const serial = await this.recover(tx, user, jo.tenantId, jo.customerId, dto.serialId, location.id, 'PULLED_OUT');
        await move(tx, { tenantId: jo.tenantId, type: 'PULL_OUT', materialId: serial.materialId, locationId: location.id, quantity: 0, serialId: serial.id, sourceType: 'PULL_OUT', sourceId: record.id, actorId: user.id });
        await tx.jobOrder.update({ where: { id: jobOrderId }, data: { materialsEncodedAt: new Date(), updatedById: user.id } });
        return tx.modemPullOut.update({
          where: { id: record.id },
          data: { serialId: serial.id, serialNumber: serial.serialNo, receivedAt: new Date(), updatedById: user.id },
        });
      });
    } catch (e) {
      rethrowUniqueViolation(e, 'This serial was already received on another pull-out');
    }
  }

  /** A unit recovered from a terminated subscriber (Inventory terminated_subscribers): → TERMINATED at a location. */
  async recoverTerminated(user: AuthUser, dto: CreateRecoveryDto) {
    const location = await this.location(null, dto.locationId, user);
    const customer = await this.prisma.customer.findFirst({ where: { id: dto.customerId, tenantId: location.tenantId, deletedAt: null } });
    if (!customer) throw new BadRequestException('Unknown customer');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const serial = await this.recover(tx, user, location.tenantId, customer.id, dto.serialId, location.id, 'TERMINATED');
        const recovery = await tx.terminatedSubscriberRecovery.create({ data: { ...dto, tenantId: location.tenantId, createdById: user.id } });
        await move(tx, { tenantId: location.tenantId, type: 'TERMINATION', materialId: serial.materialId, locationId: location.id, quantity: 0, serialId: serial.id, sourceType: 'TERMINATION', sourceId: recovery.id, actorId: user.id });
        return recovery;
      });
    } catch (e) {
      rethrowUniqueViolation(e, 'This serial was already recovered');
    }
  }

  recoveries(user: AuthUser, q: MovementsQuery) {
    return this.prisma.terminatedSubscriberRecovery.findMany({
      where: { AND: [tenantRead(user, q.tenantId), q.after ? { id: { lt: q.after } } : {}], locationId: q.locationId },
      include: {
        createdBy: NAME,
        customer: { select: { id: true, firstName: true, lastName: true, accountNumber: true } },
        serial: { select: { serialNo: true } },
        location: { select: { name: true } },
      },
      orderBy: { id: 'desc' },
      take: Math.min(q.limit ?? 100, 500),
    });
  }

  recoveryLocations(user: AuthUser, q: RecoveryLookupQuery) {
    return this.prisma.stockLocation.findMany({
      where: { ...tenantRead(user, q.tenantId), isActive: true },
      select: { id: true, name: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }

  async lookupRecoverySerial(user: AuthUser, dto: RecoverySerialLookupDto) {
    const scope = tenantRead(user, dto.tenantId);
    const rows = await this.prisma.serial.findMany({
      where: {
        ...scope,
        customerId: dto.customerId,
        customer: { ...scope, deletedAt: null },
        status: 'INSTALLED',
        serialNo: dto.serialNo,
        deletedAt: null,
      },
      select: { id: true, serialNo: true, material: { select: { code: true } } },
      orderBy: [{ material: { code: 'asc' } }, { id: 'asc' }],
    });
    return rows.map(({ id, serialNo, material }) => ({ id, serialNo, materialCode: material.code }));
  }

  /** INSTALLED at this customer → `status` at the location, conditionally (a concurrent change is a 409). */
  private async recover(tx: Prisma.TransactionClient, user: AuthUser, tenantId: string, customerId: string, serialId: string, locationId: string, status: 'PULLED_OUT' | 'TERMINATED') {
    const { count } = await tx.serial.updateMany({
      where: { id: serialId, tenantId, status: 'INSTALLED', customerId },
      data: { status, locationId, customerId: null, jobOrderId: null, updatedById: user.id },
    });
    if (count !== 1) throw new ConflictException('The serial is not installed at this customer');
    return tx.serial.findUniqueOrThrow({ where: { id: serialId } });
  }

  /**
   * A stock correction (0015): always a new document and one movement through move(), never an edit of history.
   * COUNT corrects bulk; a serial is written off or found; a reel's remaining meters are set.
   */
  async adjust(user: AuthUser, dto: CreateAdjustmentDto) {
    const kind = dto.kind ?? 'COUNT';
    const { required, optional = [] } = ADJUSTMENT_FIELDS[kind];
    const allowed = new Set<string>(['kind', 'reason', ...required, ...optional]);
    const foreign = Object.entries(dto).filter(([k, v]) => v !== undefined && !allowed.has(k)).map(([k]) => k);
    if (foreign.length) throw new BadRequestException(`${kind} does not take ${foreign.join(', ')}`);
    const missing = required.filter((k) => dto[k] === undefined || dto[k] === null);
    if (missing.length) throw new BadRequestException(`${kind} needs ${missing.join(', ')}`);
    if (kind === 'SERIAL_WRITE_OFF') return this.writeOffSerial(user, dto);
    if (kind === 'SERIAL_FOUND') return this.foundSerial(user, dto);
    if (kind === 'REEL_SET') return this.setReel(user, dto);
    if (kind === 'SERIAL_RESTORE') return this.restoreSerial(user, dto);
    return this.adjustCount(user, dto);
  }

  private async adjustCount(user: AuthUser, dto: CreateAdjustmentDto) {
    const location = await this.location(null, dto.locationId!, user);
    const material = (await this.materials(location.tenantId, [dto.materialId!])).get(dto.materialId!)!;
    if (material.kind !== 'BULK') throw new BadRequestException('Only BULK materials are adjusted by quantity');
    return this.prisma.$transaction((tx) => this.record(tx, user, {
      tenantId: location.tenantId, kind: 'COUNT', materialId: material.id, locationId: location.id, quantityDelta: dto.quantityDelta!, reason: dto.reason,
    }));
  }

  /** GOOD at a location → DEFECTIVE there, posting −1. Conditional on the state read, so a concurrent change is a 409. */
  private async writeOffSerial(user: AuthUser, dto: CreateAdjustmentDto) {
    const unit = await this.prisma.serial.findFirst({ where: { AND: [{ id: dto.serialId!, deletedAt: null }, tenantWhere(user)] } });
    if (!unit) throw new NotFoundException('Unknown serial');
    const locationId = unit.locationId;
    if (unit.status !== 'GOOD' || !locationId) throw new ConflictException(`Only a GOOD serial in stock can be written off; this one is ${unit.status}`);
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.serial.updateMany({
        where: { id: unit.id, tenantId: unit.tenantId, status: 'GOOD', locationId, deletedAt: null },
        data: { status: 'DEFECTIVE', updatedById: user.id },
      });
      if (count !== 1) throw new ConflictException('The serial changed meanwhile; reload and retry');
      return this.record(tx, user, {
        tenantId: unit.tenantId, kind: 'SERIAL_WRITE_OFF', materialId: unit.materialId, locationId, quantityDelta: -1,
        serialId: unit.id, reasonCode: dto.reasonCode, reason: dto.reason,
      });
    });
  }

  /** A written-off serial that turned up: DEFECTIVE → GOOD where it sits, posting +1. A new document; the write-off stays in history. */
  private async restoreSerial(user: AuthUser, dto: CreateAdjustmentDto) {
    const unit = await this.prisma.serial.findFirst({ where: { AND: [{ id: dto.serialId!, deletedAt: null }, tenantWhere(user)] } });
    if (!unit) throw new NotFoundException('Unknown serial');
    const locationId = unit.locationId;
    if (unit.status !== 'DEFECTIVE' || !locationId) throw new ConflictException(`Only a DEFECTIVE serial in stock can be restored; this one is ${unit.status}`);
    return this.prisma.$transaction(async (tx) => {
      // A swapped-out customer unit is also DEFECTIVE in stock; only a unit whose latest correction is a write-off comes back this way.
      const latest = await tx.stockAdjustment.findFirst({ where: { serialId: unit.id }, orderBy: { id: 'desc' }, select: { kind: true } });
      if (latest?.kind !== 'SERIAL_WRITE_OFF') throw new ConflictException('Only a serial that was written off can be restored');
      const { count } = await tx.serial.updateMany({
        where: { id: unit.id, tenantId: unit.tenantId, status: 'DEFECTIVE', locationId, deletedAt: null },
        data: { status: 'GOOD', updatedById: user.id },
      });
      if (count !== 1) throw new ConflictException('The serial changed meanwhile; reload and retry');
      return this.record(tx, user, {
        tenantId: unit.tenantId, kind: 'SERIAL_RESTORE', materialId: unit.materialId, locationId, quantityDelta: 1, serialId: unit.id, reason: dto.reason,
      });
    });
  }

  /** A unit that turned up without a delivery: a new GOOD serial, posting +1. */
  private async foundSerial(user: AuthUser, dto: CreateAdjustmentDto) {
    // A tenant user's location must be in their own tenant (400 otherwise); a super admin's location names the tenant.
    const location = user.tenantId ? await this.location(user.tenantId, dto.locationId!) : await this.location(null, dto.locationId!, user);
    const tenantId = location.tenantId;
    const material = (await this.materials(tenantId, [dto.materialId!])).get(dto.materialId!)!;
    if (material.kind !== 'SERIALIZED') throw new BadRequestException('Only SERIALIZED materials have serials');
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.assertUnique(tx, { tenantId, materialId: material.id, serialNo: dto.serialNo, macAddress: dto.macAddress });
        const serial = await tx.serial.create({
          data: {
            tenantId, materialId: material.id, serialNo: dto.serialNo!, macAddress: dto.macAddress, status: 'GOOD', locationId: location.id,
            createdById: user.id, updatedById: user.id,
          },
        });
        return this.record(tx, user, { tenantId, kind: 'SERIAL_FOUND', materialId: material.id, locationId: location.id, quantityDelta: 1, serialId: serial.id, reason: dto.reason });
      });
    } catch (e) {
      rethrowUniqueViolation(e, 'A serial number or MAC address already exists'); // a concurrent insert past the pre-check
    }
  }

  /** Sets a reel's remaining meters under a row lock, against the value the user saw, posting the difference. */
  private async setReel(user: AuthUser, dto: CreateAdjustmentDto) {
    const scope = tenantWhere(user).tenantId ?? null;
    const meters = dto.meters!;
    return this.prisma.$transaction(async (tx) => {
      const [reel] = await tx.$queryRaw<{ id: string; tenant_id: string; material_id: string; location_id: string; remaining_meters: number; total_meters: number }[]>`
        SELECT id, tenant_id, material_id, location_id, remaining_meters, total_meters FROM reels
        WHERE id = ${dto.reelId}::uuid AND deleted_at IS NULL AND (${scope}::uuid IS NULL OR tenant_id = ${scope}::uuid) FOR UPDATE`;
      if (!reel) throw new NotFoundException('Unknown reel');
      const remaining = reel.remaining_meters;
      if (dto.expectedMeters !== remaining) throw new ConflictException(`The reel has ${remaining} m left now, not ${dto.expectedMeters} m; reload and retry`);
      if (meters > reel.total_meters) throw new BadRequestException(`The reel holds at most ${reel.total_meters} m`);
      if (meters === remaining) throw new BadRequestException(`The reel already has ${remaining} m left`);
      const { count } = await tx.reel.updateMany({ where: { id: reel.id, remainingMeters: remaining }, data: { remainingMeters: meters, updatedById: user.id } });
      if (count !== 1) throw new ConflictException('The reel changed meanwhile; reload and retry');
      return this.record(tx, user, {
        tenantId: reel.tenant_id, kind: 'REEL_SET', materialId: reel.material_id, locationId: reel.location_id,
        quantityDelta: meters - remaining, reelId: reel.id, reason: dto.reason,
      });
    });
  }

  /** The adjustment document and its one movement, in the caller's transaction. */
  private async record(tx: Prisma.TransactionClient, user: AuthUser, a: {
    tenantId: string; kind: AdjustmentKind; materialId: string; locationId: string; quantityDelta: number;
    serialId?: string; reelId?: string; reasonCode?: WriteOffReason; reason: string;
  }) {
    const adjustment = await tx.stockAdjustment.create({ data: { ...a, createdById: user.id } });
    await move(tx, {
      tenantId: a.tenantId, type: 'ADJUSTMENT', materialId: a.materialId, locationId: a.locationId, quantity: a.quantityDelta,
      serialId: a.serialId, reelId: a.reelId, sourceType: 'ADJUSTMENT', sourceId: adjustment.id, actorId: user.id,
    });
    return adjustment;
  }

  /** Names the clashing field; the unique indexes stay the guard against a concurrent write. */
  private async assertUnique(tx: Prisma.TransactionClient, s: { tenantId: string; materialId: string; serialNo?: string; macAddress?: string | null }, self?: string) {
    const others = { deletedAt: null, ...(self ? { id: { not: self } } : {}) };
    if (s.serialNo !== undefined && await tx.serial.findFirst({ where: { ...others, tenantId: s.tenantId, materialId: s.materialId, serialNo: s.serialNo } })) {
      throw new ConflictException('A serial with this serial number already exists');
    }
    if (s.macAddress && await tx.serial.findFirst({ where: { ...others, tenantId: s.tenantId, macAddress: s.macAddress } })) {
      throw new ConflictException('A serial with this MAC address already exists');
    }
  }

  /**
   * Fixes a mistyped serial number or MAC (0015): no movement, audited with the reason. The number stays while a
   * job order, pull-out or installation holds a text copy of it; the MAC can be fixed in any status.
   */
  async fixSerial(user: AuthUser, id: string, dto: UpdateSerialDto) {
    if (dto.serialNo === undefined && dto.macAddress === undefined) throw new BadRequestException('Send serialNo or macAddress');
    const unit = await this.prisma.serial.findFirst({ where: { AND: [{ id, deletedAt: null }, tenantWhere(user)] } });
    if (!unit) throw new NotFoundException('Unknown serial');
    const after: { serialNo?: string; macAddress?: string | null } = {};
    if (dto.serialNo !== undefined && dto.serialNo !== unit.serialNo) after.serialNo = dto.serialNo;
    if (dto.macAddress !== undefined && dto.macAddress !== unit.macAddress) after.macAddress = dto.macAddress;
    if (!Object.keys(after).length) throw new BadRequestException('Nothing to change');
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (after.serialNo !== undefined) {
          const linked = unit.status === 'INSTALLED'
            || await tx.jobOrder.count({ where: { OR: [{ modemSerialId: id }, { bundleBoxSerialId: id }] } }) > 0
            || await tx.modemPullOut.count({ where: { serialId: id } }) > 0;
          if (linked) throw new ConflictException(LINKED_SERIAL);
        }
        await this.assertUnique(tx, { tenantId: unit.tenantId, materialId: unit.materialId, ...after }, id);
        const { count } = await tx.serial.updateMany({
          where: { id, tenantId: unit.tenantId, status: unit.status, updatedAt: unit.updatedAt, deletedAt: null },
          data: { ...after, updatedById: user.id },
        });
        if (count !== 1) throw new ConflictException('The serial changed meanwhile; reload and retry');
        await audit(tx, {
          tenantId: unit.tenantId, action: 'serial.update', entity: 'serials', entityId: id, actorId: user.id,
          data: { before: { serialNo: unit.serialNo, macAddress: unit.macAddress }, after, reason: dto.reason },
        });
        return tx.serial.findUniqueOrThrow({ where: { id } });
      });
    } catch (e) {
      rethrowUniqueViolation(e, 'A serial number or MAC address already exists');
    }
  }

  /** Transfer documents, newest first; from/to are tenant-local days. */
  async transfers(user: AuthUser, q: TransfersQuery) {
    const scope = tenantRead(user, q.tenantId);
    const where: Prisma.TransferWhereInput[] = [scope];
    if (q.after) where.push({ id: { lt: q.after } });
    if (q.from || q.to) {
      const [start, end] = await Promise.all([
        q.from ? this.localMidnight(scope.tenantId, q.from, 0) : undefined,
        q.to ? this.localMidnight(scope.tenantId, q.to, 1) : undefined,
      ]);
      where.push({ createdAt: { gte: start, lt: end } });
    }
    return this.prisma.transfer.findMany({
      where: { AND: where, fromLocationId: q.fromLocationId, toLocationId: q.toLocationId },
      include: { fromLocation: { select: { name: true } }, toLocation: { select: { name: true } }, createdBy: NAME },
      orderBy: { id: 'desc' },
      take: Math.min(q.limit ?? 50, 200),
    });
  }

  /** A transfer with its lines: the TRANSFER_OUT movements, so each item shows once (quantity positive). */
  async transferById(user: AuthUser, id: string) {
    const transfer = await this.prisma.transfer.findFirst({
      where: { AND: [{ id }, tenantWhere(user)] },
      include: { fromLocation: { select: { name: true } }, toLocation: { select: { name: true } }, createdBy: NAME },
    });
    if (!transfer) throw new NotFoundException();
    const movements = await this.prisma.stockMovement.findMany({
      where: { sourceType: 'TRANSFER', sourceId: id, type: 'TRANSFER_OUT' },
      include: {
        material: { select: { code: true, description: true } },
        serial: { select: { serialNo: true, macAddress: true } },
        reel: { select: { reelNo: true } },
      },
      orderBy: { id: 'asc' },
    });
    return {
      ...transfer,
      lines: movements.map((m) => ({ id: m.id, materialId: m.materialId, quantity: -m.quantity, material: m.material, serial: m.serial, reel: m.reel })),
    };
  }

  /** A delivery with its own lines (the DELIVERY movements it posted, not a reversal's), documents and reversal. */
  async delivery(user: AuthUser, id: string) {
    const delivery = await this.prisma.delivery.findFirst({
      where: { AND: [{ id }, tenantWhere(user)] },
      include: { location: { select: { name: true } }, reversal: { select: { reason: true, createdAt: true, createdBy: NAME } } },
    });
    if (!delivery) throw new NotFoundException();
    const [movements, files] = await Promise.all([
      this.prisma.stockMovement.findMany({
        where: { sourceType: 'DELIVERY', sourceId: id, type: 'DELIVERY' },
        include: { material: { select: { code: true, description: true } }, serial: { select: { serialNo: true } }, reel: { select: { reelNo: true } } },
        omit: INTERNAL_MOVEMENT_FIELDS,
        orderBy: { id: 'asc' },
      }),
      this.files.list('DELIVERY', id),
    ]);
    return { ...delivery, movements, files };
  }

  deliveries(user: AuthUser, q: MovementsQuery) {
    return this.prisma.delivery.findMany({
      where: { AND: [tenantRead(user, q.tenantId), q.after ? { id: { lt: q.after } } : {}], locationId: q.locationId },
      include: { createdBy: NAME, reversal: { select: { id: true } } },
      orderBy: { id: 'desc' },
      take: Math.min(q.limit ?? 50, 200),
    });
  }

  /**
   * Takes a whole delivery back (0015): every line must be undoable, or the 409 names each one that is not. Posts
   * DELIVERY_REVERSAL movements and soft-deletes the delivered serials and reels; the delivery itself is never edited.
   */
  async reverseDelivery(user: AuthUser, id: string, reason: string) {
    const delivery = await this.prisma.delivery.findFirst({ where: { AND: [{ id }, tenantWhere(user)] } });
    if (!delivery) throw new NotFoundException();
    const { tenantId, locationId } = delivery;
    try {
      return await this.prisma.$transaction(async (tx) => {
        // First, so a concurrent second reversal waits on the unique key and then fails.
        const reversal = await tx.deliveryReversal.create({ data: { tenantId, deliveryId: id, reason, createdById: user.id, updatedById: user.id } });
        const lines = await tx.stockMovement.findMany({
          where: { sourceType: 'DELIVERY', sourceId: id, type: 'DELIVERY' },
          include: { material: { select: { code: true } } },
          orderBy: { id: 'asc' },
        });
        const serialIds = lines.flatMap((l) => (l.serialId ? [l.serialId] : []));
        const reelIds = lines.flatMap((l) => (l.reelId ? [l.reelId] : []));
        // Lock in id order, serials before balances (as transfer does); the reads below then see the latest state.
        if (serialIds.length) await tx.$queryRaw`SELECT id FROM serials WHERE id = ANY(${serialIds}::uuid[]) ORDER BY id FOR UPDATE`;
        if (reelIds.length) await tx.$queryRaw`SELECT id FROM reels WHERE id = ANY(${reelIds}::uuid[]) ORDER BY id FOR UPDATE`;
        const [serials, reels, others, balances] = await Promise.all([
          tx.serial.findMany({ where: { id: { in: serialIds } } }),
          tx.reel.findMany({ where: { id: { in: reelIds } } }),
          tx.stockMovement.findMany({
            where: { OR: [{ serialId: { in: serialIds } }, { reelId: { in: reelIds } }], NOT: { type: 'DELIVERY', sourceId: id } },
            select: { serialId: true, reelId: true },
          }),
          tx.stockBalance.findMany({ where: { locationId, materialId: { in: lines.map((l) => l.materialId) } } }),
        ]);
        const serial = new Map(serials.map((x) => [x.id, x]));
        const reel = new Map(reels.map((x) => [x.id, x]));
        const touched = new Set(others.flatMap((m) => [m.serialId, m.reelId]));
        const delivered = new Map<string, number>();
        for (const l of lines) if (!l.serialId && !l.reelId) delivered.set(l.materialId, (delivered.get(l.materialId) ?? 0) + l.quantity);
        const onHand = (materialId: string) => balances.find((b) => b.materialId === materialId)?.quantity ?? 0;

        // One reason per line: the unit's own state first, then where it is, then what else happened to it.
        const blocking = lines.flatMap((l): DeliveryReversalBlock[] => {
          const block = (r: DeliveryReversalBlock['reason'], value?: string) => [{ movementId: l.id, materialCode: l.material.code, ...(value ? { value } : {}), reason: r }];
          if (l.serialId) {
            const s = serial.get(l.serialId)!;
            if (s.status !== 'GOOD') return block('SERIAL_NOT_GOOD', s.serialNo);
            if (s.locationId !== locationId) return block('MOVED', s.serialNo);
            return touched.has(s.id) ? block('HAS_OTHER_MOVEMENTS', s.serialNo) : [];
          }
          if (l.reelId) {
            const r = reel.get(l.reelId)!;
            if (r.remainingMeters !== r.totalMeters) return block('REEL_USED', r.reelNo);
            if (r.locationId !== locationId) return block('MOVED', r.reelNo);
            return touched.has(r.id) ? block('HAS_OTHER_MOVEMENTS', r.reelNo) : [];
          }
          return delivered.get(l.materialId)! > onHand(l.materialId) ? block('BULK_SHORT') : [];
        });
        if (blocking.length) throw new ConflictException({ message: `${blocking.length} line(s) cannot be undone`, blocking });

        // Unreachable while the rows are locked above; kept so a missed lock fails closed.
        const changed = () => new ConflictException('The delivered stock changed meanwhile; reload and retry');
        const now = new Date();
        const data = { deletedAt: now, updatedById: user.id };
        if ((await tx.serial.updateMany({ where: { id: { in: serialIds }, status: 'GOOD', locationId, deletedAt: null }, data })).count !== serialIds.length) throw changed();
        if ((await tx.reel.updateMany({ where: { id: { in: reelIds }, locationId, deletedAt: null }, data })).count !== reelIds.length) throw changed();
        for (const l of [...lines].sort((a, b) => a.materialId.localeCompare(b.materialId))) { // fixed lock order across reversals
          await move(tx, {
            tenantId, type: 'DELIVERY_REVERSAL', materialId: l.materialId, locationId, quantity: -l.quantity,
            serialId: l.serialId ?? undefined, reelId: l.reelId ?? undefined, sourceType: 'DELIVERY', sourceId: id, actorId: user.id,
          });
        }
        await audit(tx, { tenantId, action: 'delivery.reverse', entity: 'deliveries', entityId: id, actorId: user.id, data: { reason, lines: lines.length } });
        return reversal;
      }, LONG_TX);
    } catch (e) {
      rethrowUniqueViolation(e, 'This delivery was already reversed');
    }
  }

  /** Delivery documents (Inventory delivery_attachments): images, PDF, XLSX/XLS, DOCX, CSV; private like every file. */
  async attachToDelivery(user: AuthUser, id: string, upload: Express.Multer.File | undefined) {
    const { tenantId } = await this.delivery(user, id);
    return this.files.store(user, { type: 'DELIVERY', id, tenantId }, 'DELIVERY_DOCUMENT', upload);
  }

  async deliveryFile(user: AuthUser, id: string, fileId: string) {
    await this.delivery(user, id);
    return this.files.download('DELIVERY', id, fileId);
  }

  async removeDeliveryFile(user: AuthUser, id: string, fileId: string) {
    await this.delivery(user, id);
    await this.files.remove(user, 'DELIVERY', id, fileId);
  }

  /**
   * Inventory summary (I-F19; legacy columns UNKNOWN): per material, usable stock by location type, plus serials
   * that are not usable stock, by status. Every number traces to the ledger and the serial records.
   */
  async summary(user: AuthUser, q: StockQuery) {
    const scope = tenantRead(user, q.tenantId);
    const [materials, balances, serials] = await Promise.all([
      this.prisma.material.findMany({ where: { AND: [scope], isActive: true }, orderBy: { code: 'asc' } }),
      this.prisma.stockBalance.findMany({ where: { AND: [scope] }, include: { location: { select: { type: true } } } }),
      this.prisma.serial.groupBy({ by: ['materialId', 'status'], where: { AND: [scope], status: { not: 'GOOD' }, deletedAt: null }, _count: true }),
    ]);
    return materials.map((m) => {
      const usable = (type: string) =>
        balances.filter((b) => b.materialId === m.id && b.location.type === type).reduce((sum, b) => sum + b.quantity, 0);
      const count = (status: string) => serials.find((s) => s.materialId === m.id && s.status === status)?._count ?? 0;
      return {
        materialId: m.id,
        code: m.code,
        description: m.description,
        kind: m.kind,
        usable: { warehouse: usable('WAREHOUSE'), crew: usable('CREW'), other: usable('OTHER') },
        serials: { installed: count('INSTALLED'), defective: count('DEFECTIVE'), pulledOut: count('PULLED_OUT'), terminated: count('TERMINATED') },
      };
    });
  }

  balances(user: AuthUser, q: StockQuery) {
    return this.prisma.stockBalance.findMany({
      where: { AND: [tenantRead(user, q.tenantId)], materialId: q.materialId, locationId: q.locationId },
      include: { material: { select: { code: true, description: true, kind: true } }, location: { select: { name: true, type: true } } },
      orderBy: [{ locationId: 'asc' }, { materialId: 'asc' }],
    });
  }

  async lookupSerials(user: AuthUser, dto: SerialLookupDto) {
    const serialNos = dto.serialNos ?? [];
    const macAddresses = dto.macAddresses ?? [];
    if (!serialNos.length && !macAddresses.length) throw new BadRequestException('Provide serialNos or macAddresses');
    const found = await this.prisma.serial.findMany({
      where: {
        AND: [tenantRead(user, dto.tenantId)],
        deletedAt: null,
        OR: [
          ...(serialNos.length ? [{ serialNo: { in: serialNos }, materialId: dto.materialId, locationId: dto.locationId }] : []),
          ...(macAddresses.length ? [{ macAddress: { in: macAddresses } }] : []),
        ],
      },
      select: { id: true, serialNo: true, macAddress: true, materialId: true, locationId: true, status: true },
    });
    const have = new Set(found.map((s) => s.serialNo.toLowerCase())); // serial_no is citext
    return { found, missing: serialNos.filter((n) => !have.has(n.toLowerCase())) };
  }

  movements(user: AuthUser, q: StockMovementsQuery) {
    return this.prisma.stockMovement.findMany({
      where: { AND: [tenantRead(user, q.tenantId), q.after ? { id: { lt: q.after } } : {}], materialId: q.materialId, locationId: q.locationId, sourceId: q.sourceId, type: q.type },
      include: { serial: { select: { serialNo: true } }, reel: { select: { reelNo: true } }, createdBy: NAME },
      omit: INTERNAL_MOVEMENT_FIELDS,
      orderBy: { id: 'desc' },
      take: Math.min(q.limit ?? 100, 500),
    });
  }

  serials(user: AuthUser, q: SerialsQuery) {
    return this.prisma.serial.findMany({
      where: {
        AND: [tenantRead(user, q.tenantId), q.after ? { id: { lt: q.after } } : {}],
        materialId: q.materialId,
        locationId: q.locationId,
        status: q.status,
        deletedAt: null,
        serialNo: q.serialNo ? { contains: q.serialNo, mode: 'insensitive' } : undefined,
      },
      orderBy: { id: 'desc' },
      take: Math.min(q.limit ?? 100, 500),
    });
  }

  reels(user: AuthUser, q: StockQuery) {
    return this.prisma.reel.findMany({
      where: { AND: [tenantRead(user, q.tenantId)], materialId: q.materialId, locationId: q.locationId, deletedAt: null },
      orderBy: { reelNo: 'asc' },
    });
  }

  /** Active location in the tenant. With `user` instead of a tenant, the caller's tenant scope decides (404 otherwise). */
  private async location(tenantId: string | null, id: string, user?: AuthUser) {
    const where: Prisma.StockLocationWhereInput = user ? { AND: [{ id }, tenantWhere(user)] } : { id, tenantId: tenantId! };
    const location = await this.prisma.stockLocation.findFirst({ where: { AND: [where], isActive: true } });
    if (!location) throw user ? new NotFoundException('Unknown stock location') : new BadRequestException('Unknown or inactive stock location');
    return location;
  }

  private async materials(tenantId: string, ids: string[]): Promise<Map<string, Material>> {
    const rows = await this.prisma.material.findMany({ where: { id: { in: ids }, tenantId, isActive: true } });
    if (rows.length !== new Set(ids).size) throw new BadRequestException('Unknown or inactive material');
    return new Map(rows.map((m) => [m.id, m]));
  }

  private async crewLocation(jobOrderId: string) {
    const last = await this.prisma.jobOrderDispatch.findFirst({ where: { jobOrderId }, orderBy: { id: 'desc' }, include: { crew: true } });
    return last?.crew?.stockLocationId ?? null;
  }

  /** The bad entries only. `locationId` is left out unless the unit is in stock somewhere else. */
  private classify(entries: { value: string; row?: { locationId: string | null; status?: string } }[], fromId: string): TransferRejection[] {
    return entries.flatMap(({ value, row }): TransferRejection[] => {
      if (!row) return [{ value, reason: 'NOT_FOUND' }];
      if (row.locationId !== fromId) return [row.locationId ? { value, reason: 'WRONG_LOCATION', locationId: row.locationId } : { value, reason: 'WRONG_LOCATION' }];
      return row.status && row.status !== 'GOOD' ? [{ value, reason: 'NOT_GOOD' }] : [];
    });
  }

  private notInStock(invalid: TransferRejection[]) {
    return new ConflictException({ message: `${invalid.length} item(s) are not in stock at the source location`, invalid });
  }

  /** The field an item needs for its material's kind. Arrays must be non-empty. */
  private need<T>(value: T | undefined, material: Material, field: string): T {
    if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) {
      throw new BadRequestException(`${material.code} is ${material.kind}: ${field} is required`);
    }
    return value;
  }
}
