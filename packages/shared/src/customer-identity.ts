import type { CustomerStatus } from './business-center.js';

export interface IdentityProbe {
  firstName?: string | null;
  lastName?: string | null;
  birthday?: string | Date | null;
  mobileNumber?: string | null;
}

/** All a duplicate warning may show about a customer the caller might not have access to (0007). */
export interface DuplicateMatch {
  id: string;
  name: string;
  accountNumber: string | null;
  status: CustomerStatus;
  mobileLast4: string;
}

/** Lower case, without accents and punctuation, single spaces. */
export const normalizeText = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** First and last name; the middle name is ignored because it is often left out. */
export function normalizeName(firstName: string | null | undefined, lastName: string | null | undefined): string | null {
  const [first, last] = [normalizeText(firstName ?? ''), normalizeText(lastName ?? '')];
  return first && last ? `${first} ${last}` : null;
}

/** The last ten digits, so 09…, +639… and 639… agree. */
export function normalizeMobile(value: string | null | undefined): string | null {
  const digits = (value ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : null;
}

/** 'YYYY-MM-DD'. */
export function normalizeBirthday(value: string | Date | null | undefined): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  return value && /^\d{4}-\d{2}-\d{2}(?:$|[T ])/.test(value) ? value.slice(0, 10) : null;
}

/** 0007: two customers are probably the same person when their keys are equal. Null when any part is missing: no match. */
export function identityKey(p: IdentityProbe): string | null {
  // Spacing is dropped for the match ('MA. TERESA', 'MA TERESA', 'MATERESA'): a warning never blocks, and birthday and mobile must agree too.
  const parts = [normalizeName(p.firstName, p.lastName)?.replace(/ /g, '') ?? null, normalizeBirthday(p.birthday), normalizeMobile(p.mobileNumber)];
  return parts.every((x) => x !== null) ? parts.join('|') : null;
}
