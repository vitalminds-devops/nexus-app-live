import { BadRequestException, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface AddressCodes {
  provinceCode?: string | null;
  cityCode?: string | null;
  barangayCode?: string | null;
}

/** Codes plus the names copied next to them, ready to store. */
export interface ResolvedAddress {
  provinceCode: string | null;
  cityCode: string | null;
  barangayCode: string | null;
  province: string | null;
  city: string | null;
  barangay: string | null;
}

const LEVELS = [
  ['provinceCode', 'PROVINCE'],
  ['cityCode', 'CITY'],
  ['barangayCode', 'BARANGAY'],
] as const;

/** PSGC locations (DATA-MODEL psgc_locations): pickers and address validation. */
@Injectable()
export class LocationsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Children of `parent`, or the provinces of the caller's service area (all provinces when it is empty or `all`). */
  async list(user: AuthUser, parent?: string, all = false) {
    if (parent) return this.prisma.psgcLocation.findMany({ where: { parentCode: parent }, select: { code: true, name: true }, orderBy: { name: 'asc' } });
    const area = user.tenantId && !all ? (await this.prisma.tenant.findUniqueOrThrow({ where: { id: user.tenantId } })).serviceArea : [];
    return this.prisma.psgcLocation.findMany({
      where: { level: 'PROVINCE', ...(area.length ? { code: { in: area } } : {}) },
      select: { code: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Checks that the codes form one chain (barangay in city in province) inside the tenant's service area.
   * A lower level needs the one above it; leaving the lower levels empty is allowed.
   */
  async resolve(tenantId: string, codes: AddressCodes, db: Prisma.TransactionClient = this.prisma): Promise<ResolvedAddress> {
    const given = LEVELS.filter(([k]) => codes[k]);
    const rows = await db.psgcLocation.findMany({ where: { code: { in: given.map(([k]) => codes[k]!) } } });
    const out: ResolvedAddress = { provinceCode: null, cityCode: null, barangayCode: null, province: null, city: null, barangay: null };
    let parent: string | null = null;
    for (const [i, [key, level]] of LEVELS.entries()) {
      const code = codes[key];
      if (!code) {
        if (LEVELS.slice(i + 1).some(([k]) => codes[k])) throw new BadRequestException(`${key} is required with the levels below it`);
        break;
      }
      const row = rows.find((r) => r.code === code);
      if (!row || row.level !== level || (parent && row.parentCode !== parent)) throw new BadRequestException(`Unknown ${key} for this address`);
      out[key] = code;
      out[level === 'PROVINCE' ? 'province' : level === 'CITY' ? 'city' : 'barangay'] = row.name;
      parent = code;
    }
    if (out.provinceCode) {
      const { serviceArea } = await db.tenant.findUniqueOrThrow({ where: { id: tenantId } });
      if (serviceArea.length && !serviceArea.includes(out.provinceCode)) throw new BadRequestException('Province is outside the service area');
    }
    return out;
  }

  /** A tenant's service area must list existing provinces. */
  async checkServiceArea(codes: string[] | undefined) {
    if (!codes?.length) return;
    const found = await this.prisma.psgcLocation.count({ where: { code: { in: codes }, level: 'PROVINCE' } });
    if (found !== new Set(codes).size) throw new BadRequestException('serviceArea must list PSGC province codes');
  }
}
