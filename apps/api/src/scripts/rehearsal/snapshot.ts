import { CUSTOMER_STATUSES, MATERIAL_KINDS } from '@nexus/shared';
import { parseCsv } from '../../collections/csv.js';
import { fold, type LegacyMap, type Row } from './types.js';

/** `missing` lists the required headers that are absent or appear twice. */
export function rowsFromCsv(text: string, required: string[]): { rows: Row[]; missing: string[] } {
  const [header = [], ...lines] = parseCsv(text);
  const names = header.map(fold);
  const rows = lines.map((cells, i) => {
    if (cells.slice(names.length).some((c) => c.trim())) throw new Error(`Row ${i + 1} has more values than the header`);
    return Object.fromEntries(names.map((name, c) => [name, (cells[c] ?? '').trim()]));
  });
  return { rows, missing: required.filter((r) => names.filter((n) => n === r).length !== 1) };
}

const VALUE_CHECKS: Record<Exclude<keyof LegacyMap, 'mainLocationId'>, (v: unknown) => boolean> = {
  materialType: (v) => (MATERIAL_KINDS as readonly unknown[]).includes(v),
  materialActive: (v) => typeof v === 'boolean',
  subscriberStatus: (v) => (CUSTOMER_STATUSES as readonly unknown[]).includes(v),
};

/** Reads the owner's map. Any mistake in it is an error: a typo must not become a mapping. */
export function parseLegacyMap(json: string): LegacyMap {
  const input = JSON.parse(json) as Record<string, unknown>;
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('The map must be a JSON object');
  const out: Record<string, unknown> = { materialType: {}, materialActive: {}, subscriberStatus: {}, mainLocationId: '' };
  for (const [part, value] of Object.entries(input)) {
    if (part === 'mainLocationId' && typeof value === 'string') {
      out[part] = fold(value);
      continue;
    }
    const check = Object.hasOwn(VALUE_CHECKS, part) ? VALUE_CHECKS[part as keyof typeof VALUE_CHECKS] : null;
    const entries = value && typeof value === 'object' ? Object.entries(value).map(([k, v]) => [fold(k), v] as const) : [];
    if (!check || !entries.every(([, v]) => check(v)) || new Set(entries.map(([k]) => k)).size !== entries.length) {
      throw new Error(`Invalid or repeated entry in the map: ${part}`);
    }
    out[part] = Object.fromEntries(entries);
  }
  return out as unknown as LegacyMap;
}
