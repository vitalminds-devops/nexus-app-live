import { ConflictException } from '@nestjs/common';
import type { MovementType, Prisma } from '../generated/prisma/client.js';

export interface Movement {
  tenantId: string;
  type: MovementType;
  materialId: string;
  locationId: string;
  /** Signed: + into the location, − out of it. Serials count 1, reels count meters. */
  quantity: number;
  serialId?: string;
  reelId?: string;
  sourceType: 'DELIVERY' | 'TRANSFER' | 'USAGE' | 'ADJUSTMENT' | 'PULL_OUT' | 'TERMINATION';
  sourceId: string;
  actorId: string;
  previousCustomerId?: string;
  previousJobOrderId?: string | null;
}

/**
 * The only writer of stock (0008): appends the movement and applies it to the balance in the caller's transaction.
 * Writing the balance row locks it, so concurrent movements serialize; the stock_balances_non_negative CHECK
 * turns an overdraw into a 409 and rolls the whole document back.
 */
export async function move(tx: Prisma.TransactionClient, m: Movement) {
  // A zero-quantity row is a trace only: a non-usable serial (e.g. a returned defective unit) changed place.
  if (m.quantity === 0 && !m.serialId) return;
  await tx.stockMovement.create({
    data: {
      tenantId: m.tenantId,
      type: m.type,
      materialId: m.materialId,
      locationId: m.locationId,
      quantity: m.quantity,
      serialId: m.serialId,
      reelId: m.reelId,
      sourceType: m.sourceType,
      sourceId: m.sourceId,
      createdById: m.actorId,
      previousCustomerId: m.previousCustomerId,
      previousJobOrderId: m.previousJobOrderId,
    },
  });
  if (m.quantity === 0) return;
  if (m.quantity > 0) {
    await tx.$executeRaw`
      INSERT INTO stock_balances (tenant_id, material_id, location_id, quantity, updated_at)
      VALUES (${m.tenantId}::uuid, ${m.materialId}::uuid, ${m.locationId}::uuid, ${m.quantity}, now())
      ON CONFLICT (material_id, location_id) DO UPDATE SET quantity = stock_balances.quantity + EXCLUDED.quantity, updated_at = now()`;
    return;
  }
  // Withdrawals can't use the upsert: Postgres checks the CHECK on the proposed (negative) insert row first.
  // A missing balance row means zero stock.
  let updated = 0;
  try {
    updated = await tx.$executeRaw`
      UPDATE stock_balances SET quantity = quantity + ${m.quantity}, updated_at = now()
      WHERE material_id = ${m.materialId}::uuid AND location_id = ${m.locationId}::uuid`;
  } catch (e) {
    if (!String(e).includes('stock_balances_non_negative')) throw e;
  }
  if (updated !== 1) throw new ConflictException('Not enough stock at the source location');
}
