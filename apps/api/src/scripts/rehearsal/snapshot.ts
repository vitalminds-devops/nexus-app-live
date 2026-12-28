import { CUSTOMER_STATUSES, MATERIAL_KINDS } from '@nexus/shared';
import { parseCsv } from '../../collections/csv.js';
import { fold, type LegacyMap, type Row } from './types.js';

/**
 * parseCsv accepts a stray quote and reads on to the next one, so whole rows vanish and the input counts shrink with them.
 * Follows the same quoting states and refuses the file instead.
 */
function checkQuotes(text: string): void {
  let state: 'start' | 'plain' | 'quoted' | 'closed' = 'start';
  let line = 1;
  let opened = 1;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n' || (c === '\r' && text[i + 1] !== '\n')) line++;
    if (state === 'quoted') {
      if (c !== '"') continue;
      if (text[i + 1] === '"') i++;
      else state = 'closed';
    } else if (c === ',' || c === '\n' || c === '\r') state = 'start';
    else if (state === 'closed') throw new Error(`Line ${line}: text after a closing quote`);
    else if (c !== '"') state = 'plain';
    else if (state === 'plain') throw new Error(`Line ${line}: a quote inside an unquoted value`);
    else {
      state = 'quoted';
      opened = line;
    }
  }
  if (state === 'quoted') throw new Error(`Line ${opened}: a quoted value is never closed`);
}

/** `missing` lists the required headers that are absent or appear twice. */
export function rowsFromCsv(text: string, required: string[]): { rows: Row[]; missing: string[] } {
  checkQuotes(text);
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
  const text = json.replace(/^\uFEFF/, '');
  const input = JSON.parse(text) as Record<string, unknown>;
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('The map must be a JSON object');
  const out: Record<string, unknown> = { materialType: {}, materialActive: {}, subscriberStatus: {}, mainLocationId: '' };
  for (const [part, value] of Object.entries(input)) {
    if (part === 'mainLocationId' && typeof value === 'string') {
      out[part] = fold(value);
      continue;
    }
    const check = Object.hasOwn(VALUE_CHECKS, part) ? VALUE_CHECKS[part as keyof typeof VALUE_CHECKS] : null;
    const entries = Object.entries(value ?? {}).map(([k, v]) => [fold(k), v] as const);
    if (!check || typeof value !== 'object' || !entries.every(([, v]) => check(v)) || new Set(entries.map(([k]) => k)).size !== entries.length) {
      throw new Error(`Invalid or repeated entry in the map: ${part}`);
    }
    out[part] = Object.fromEntries(entries);
  }
  // JSON.parse keeps the last of two equal keys. Match every string, so a quote or colon inside one is not mistaken for a key.
  const written = [...text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?/g)].filter((m) => m[1]).length;
  const kept = Object.values(input).reduce<number>((n, v) => n + 1 + (typeof v === 'object' ? Object.keys(v ?? {}).length : 0), 0);
  if (written !== kept) throw new Error('The map holds the same key twice');
  return out as unknown as LegacyMap;
}
