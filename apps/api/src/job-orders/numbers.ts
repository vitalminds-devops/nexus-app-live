import type { Prisma } from '../generated/prisma/client.js';

/** YYYY-MM-DD of `at` in the tenant's timezone. */
export function businessDay(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/**
 * Next {PREFIX}-{YYYYMMDD}-{NNNN} for the tenant (0009). Must run inside the transaction that inserts the
 * document: the upsert row-locks the counter, so concurrent callers get distinct numbers and a rollback frees none.
 */
export async function nextNumber(tx: Prisma.TransactionClient, tenantId: string, prefix: string, day: string): Promise<string> {
  const [{ last_value }] = await tx.$queryRaw<{ last_value: number }[]>`
    INSERT INTO number_sequences (tenant_id, prefix, day, last_value)
    VALUES (${tenantId}::uuid, ${prefix}, ${day}::date, 1)
    ON CONFLICT (tenant_id, prefix, day) DO UPDATE SET last_value = number_sequences.last_value + 1
    RETURNING last_value`;
  return `${prefix}-${day.replaceAll('-', '')}-${String(last_value).padStart(4, '0')}`;
}
