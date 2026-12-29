import { identityKey, type DuplicateMatch, type IdentityProbe } from "@nexus/shared";
import { api } from "@/lib/api";

/**
 * Customers that are probably the same person (0007). Never throws: the warning must not stand in the way of saving,
 * so a failed or slow check counts as no match.
 */
export async function checkDuplicates({ firstName, lastName, birthday, mobileNumber, tenantId }: IdentityProbe & { tenantId?: string | null }): Promise<DuplicateMatch[]> {
  const probe = { firstName, lastName, birthday, mobileNumber };
  if (!identityKey(probe)) return [];
  // One timer covers the whole call, the token refresh included: api() waits on the refresh, which no abort signal reaches.
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<DuplicateMatch[]>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve([]);
    }, 5000);
  });
  try {
    return await Promise.race([api<DuplicateMatch[]>("POST", "/customers/duplicate-check", { ...probe, tenantId: tenantId ?? undefined }, { signal: controller.signal }), timeout]);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
