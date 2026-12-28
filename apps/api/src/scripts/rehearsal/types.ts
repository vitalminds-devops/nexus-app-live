import type { CustomerStatus, MaterialKind } from '@nexus/shared';

/** Header name (lower case) -> cell, trimmed. An empty string is a legacy NULL or blank. */
export type Row = Record<string, string>;

/** What each legacy value means, decided by the owner. Nothing is guessed: a value that is not listed is reported. */
export interface LegacyMap {
  /** Keys are the raw values, lower-cased. */
  materialType: Record<string, MaterialKind>;
  materialActive: Record<string, boolean>;
  subscriberStatus: Record<string, CustomerStatus>;
  /** The legacy location id that `main` is merged into; empty when `main` becomes its own warehouse. */
  mainLocationId: string;
}

export interface Rejection {
  table: string;
  /** The legacy primary key, never a name or an account number. */
  key: string;
  reason: string;
}

/** Trimmed and case-insensitive, as the citext columns and unique keys of Nexus compare. */
export const fold = (s: string | undefined) => (s ?? '').trim().toLowerCase();

/** The owner's mapping for a raw value, or undefined. Own keys only, so a value such as "constructor" is not found. */
export const mapped = <T>(map: Record<string, T>, raw: string | undefined): T | undefined =>
  Object.hasOwn(map, fold(raw)) ? map[fold(raw)] : undefined;

/** How often each non-blank value occurs. */
export function tally(values: string[]): Map<string, number> {
  const n = new Map<string, number>();
  for (const v of values) if (v) n.set(v, (n.get(v) ?? 0) + 1);
  return n;
}
