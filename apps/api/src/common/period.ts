import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';

// Used when the caller has no tenant (a SUPER_ADMIN reading across tenants).
const DEFAULT_TIMEZONE = 'Asia/Manila';

export interface MonthBounds {
  /** The month's first instant in the tenant timezone, and the next month's. */
  start: Date;
  end: Date;
  /** The same bounds as tenant-local days (YYYY-MM-DD) for `@db.Date` columns. */
  startDay: string;
  endDay: string;
  timezone: string;
}

/** The current calendar month in the tenant's timezone, computed by PostgreSQL so DST and zone rules are exact. */
export async function monthBounds(prisma: PrismaService, tenantId?: string | null): Promise<MonthBounds> {
  const [r] = await prisma.$queryRaw<{ s: Date; e: Date; sd: string; ed: string; tz: string }[]>(Prisma.sql`
    SELECT (m.ls AT TIME ZONE m.tz) AS s, ((m.ls + interval '1 month') AT TIME ZONE m.tz) AS e,
           to_char(m.ls, 'YYYY-MM-DD') AS sd, to_char(m.ls + interval '1 month', 'YYYY-MM-DD') AS ed, m.tz
    FROM (
      SELECT date_trunc('month', now() AT TIME ZONE z.tz) AS ls, z.tz
      FROM (SELECT COALESCE((SELECT timezone FROM tenants WHERE id = ${tenantId ?? null}::uuid), ${DEFAULT_TIMEZONE}) AS tz) z
    ) m`);
  return { start: r.s, end: r.e, startDay: r.sd, endDay: r.ed, timezone: r.tz };
}
