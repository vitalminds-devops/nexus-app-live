import { BadRequestException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';

/**
 * Prisma `where` fragment for tenant-owned rows (0004). Every query on tenant-owned data uses it.
 * SUPER_ADMIN sees all tenants; everyone else only the tenant on their user row.
 * Combine scope fragments with `AND: [...]`, never by spreading: a spread silently overwrites same-named keys.
 */
export function tenantWhere(user: AuthUser): { tenantId?: string } {
  return user.role === 'SUPER_ADMIN' ? {} : { tenantId: user.tenantId! };
}

/**
 * Tenant for a new row. Taken from the caller, never from the client,
 * except SUPER_ADMIN who has no tenant and must name one.
 */
export function tenantForCreate(user: AuthUser, requested?: string): string {
  if (user.role !== 'SUPER_ADMIN') return user.tenantId!;
  if (!requested) throw new BadRequestException('tenantId is required');
  return requested;
}

/** Scope for warehouse reads: SUPER_ADMIN must name the tenant; everyone else gets their own. */
export function tenantRead(user: AuthUser, requested?: string): { tenantId: string } {
  return { tenantId: tenantForCreate(user, requested) };
}

/**
 * Scope for lists a SUPER_ADMIN may narrow to one tenant (Settings works on the tenant picked in the sidebar).
 * Without `requested` a SUPER_ADMIN still sees every tenant; everyone else always gets their own.
 */
export function tenantList(user: AuthUser, requested?: string): { tenantId?: string } {
  return user.role === 'SUPER_ADMIN' && requested ? { tenantId: requested } : tenantWhere(user);
}
