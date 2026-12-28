import { identityKey, type DuplicateMatch, type IdentityProbe } from "@nexus/shared";
import { api } from "@/lib/api";

/**
 * Customers that are probably the same person (0007). Never throws: the warning must not stand in the way of saving,
 * so a failed or slow check counts as no match.
 */
export async function checkDuplicates({ firstName, lastName, birthday, mobileNumber, tenantId }: IdentityProbe & { tenantId?: string | null }): Promise<DuplicateMatch[]> {
  const probe = { firstName, lastName, birthday, mobileNumber };
  if (!identityKey(probe)) return [];
  try {
    return await api<DuplicateMatch[]>("POST", "/customers/duplicate-check", { ...probe, tenantId: tenantId ?? undefined }, { signal: AbortSignal.timeout(5000) });
  } catch {
    return [];
  }
}
