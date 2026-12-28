// The mapping rules and controls of docs/plan/STOCK-OPENING-IMPORTER.md, as pure functions: no I/O, no clock, no randomness.
import type { MaterialKind, SerialStatus } from '@nexus/shared';
import { fold, mapped, tally, type LegacyMap, type Rejection, type Row } from './types.js';

export interface OpeningLine {
  /** `OPENING|<material code>|<location key>`: the stable identity that stops a second import. */
  sourceKey: string;
  materialCode: string;
  locationKey: string;
  quantity: number;
}

export interface ControlCheck {
  name: 'SYSTEM_INVENTORY_SUM' | 'SERIAL_COUNT' | 'REEL_METERS' | 'LEDGER_SUM';
  key: string;
  /** NaN when a source counter is not a number; the check then fails. */
  expected: number;
  actual: number;
  ok: boolean;
}

export type StockTable = 'materials' | 'locations' | 'allocations' | 'serials' | 'reels';
export type StockInput = Record<StockTable, Row[]>;

export interface StockResult {
  /** Approved positive pairs only. */
  lines: OpeningLine[];
  rejected: Rejection[];
  needsReview: Rejection[];
  controls: ControlCheck[];
  /** input = accepted + rejected + review */
  counts: Record<StockTable, { input: number; accepted: number; rejected: number; review: number }>;
  /** `<table>.<column> <raw value>` -> rows, for every value the owner's map or the audit does not cover. */
  unmapped: Record<string, number>;
}

const SERIAL_STATUS: Record<string, SerialStatus> = {
  Good: 'GOOD', Defective: 'DEFECTIVE', 'Pulled Out': 'PULLED_OUT', 'Terminated Subscriber': 'TERMINATED',
};
/** stock_balances.quantity and reels.*_meters are 32-bit integers. */
const MAX_INT = 2_147_483_647;

/** The reason a quantity cannot be loaded, or null. `5.00` is a whole number. */
function quantityError(raw: string): string | null {
  if (raw === '') return 'MISSING_VALUE';
  if (!/^-?\d+(\.0+)?$/.test(raw)) return 'NON_INTEGER';
  if (Number(raw) < 0) return 'NEGATIVE';
  return Number(raw) > MAX_INT ? 'OUT_OF_RANGE' : null;
}
/** A raw counter for the controls; a blank is not zero. */
const counter = (raw: string) => (raw === '' ? NaN : Number(raw));
const add = (sums: Map<string, number>, key: string, n: number) => sums.set(key, (sums.get(key) ?? 0) + n);

export function applyStockRules(input: StockInput, map: LegacyMap): StockResult {
  const rejected: Rejection[] = [];
  const needsReview: Rejection[] = [];
  const counts = {} as StockResult['counts'];
  const unmapped: Record<string, number> = {};
  const note = (column: string, raw: string) => {
    const k = `${column} ${raw || '(blank)'}`;
    unmapped[k] = (unmapped[k] ?? 0) + 1;
  };

  /** Gives every row exactly one disposition. `judge` returns undefined to accept it. */
  const each = (table: StockTable, primaryKey: string, judge: (row: Row) => { reject: string } | { review: string } | undefined) => {
    const c = (counts[table] = { input: input[table].length, accepted: 0, rejected: 0, review: 0 });
    const uses = tally(input[table].map((r) => fold(r[primaryKey])));
    for (const row of input[table]) {
      const key = row[primaryKey];
      const verdict = !key ? { reject: 'MISSING_KEY' } : uses.get(fold(key))! > 1 ? { reject: 'DUPLICATE_KEY' } : judge(row);
      if (!verdict) c.accepted++;
      else if ('reject' in verdict) {
        c.rejected++;
        rejected.push({ table, key, reason: verdict.reject });
      } else {
        c.review++;
        needsReview.push({ table, key, reason: verdict.review });
      }
    }
  };

  const mainKey = fold(map.mainLocationId) || 'main';
  const locations = new Set(map.mainLocationId ? [] : ['main']);
  /** A legacy id. No spelling of `main` is one, so none can pass as the main warehouse; '' is never a known location. */
  const idKey = (raw: string) => (fold(raw) === 'main' ? '' : fold(raw));
  /** serials.location and reels.location: an id, or exactly `main`. Any other spelling needs review. */
  const place = (raw: string) => (raw === 'main' ? mainKey : idKey(raw));
  const names = tally(input.locations.map((l) => fold(l.name)));
  each('locations', 'id', (l) => {
    if (!l.name) return { reject: 'MISSING_VALUE' };
    if (names.get(fold(l.name))! > 1) return { review: 'DUPLICATE_NAME' };
    locations.add(fold(l.id));
  });

  // Every source row that claims a pair. Legacy keeps a zero row for each pair, so one at main is not a second claim.
  const pairOf = (code: string, location: string) => `${fold(code)}|${location}`;
  const isMainFiller = (a: Row) => idKey(a.location_id) === mainKey && counter(a.quantity) === 0;
  const claims = tally([
    ...input.materials.map((m) => pairOf(m.code, mainKey)),
    ...input.allocations.filter((a) => !isMainFiller(a)).map((a) => pairOf(a.material_code, idKey(a.location_id))),
  ]);

  const lines: OpeningLine[] = [];
  const approved = new Map<string, number>();
  const balance = (code: string, location: string, raw: string) => {
    const pair = pairOf(code, location);
    if (claims.get(pair)! > 1) return { reject: 'DUPLICATE_PAIR' };
    const error = quantityError(raw);
    if (error) return { reject: error };
    if (!locations.has(location)) return { reject: 'MISSING_REF' };
    const quantity = Number(raw);
    if (quantity === 0) return;
    approved.set(pair, quantity);
    lines.push({ sourceKey: `OPENING|${pair}`, materialCode: fold(code), locationKey: location, quantity });
  };

  const kinds = new Map<string, MaterialKind>();
  each('materials', 'code', (m) => {
    const kind = mapped(map.materialType, m.type);
    const active = mapped(map.materialActive, m.status);
    if (!kind) note('materials.type', m.type);
    if (active === undefined) note('materials.status', m.status);
    if (!kind) return { reject: 'UNMAPPED_TYPE' };
    if (active === undefined) return { reject: 'UNMAPPED_STATUS' };
    // Known from here on: a bad main balance rejects this row, not the stock at other locations.
    kinds.set(fold(m.code), kind);
    return balance(m.code, mainKey, m.available_for_request);
  });

  each('allocations', 'id', (a) => {
    if (!kinds.has(fold(a.material_code))) return { reject: 'MISSING_REF' };
    return isMainFiller(a) ? undefined : balance(a.material_code, idKey(a.location_id), a.quantity);
  });

  // Units actually found per pair: GOOD serials, or remaining meters.
  const units = new Map<string, number>();
  const serialUses = tally(input.serials.map((s) => s.serial_no && pairOf(s.material_code, fold(s.serial_no))));
  const macUses = tally(input.serials.map((s) => fold(s.mac_address)));
  each('serials', 'id', (s) => {
    const kind = kinds.get(fold(s.material_code));
    if (!kind) return { reject: 'MISSING_REF' };
    if (!s.serial_no) return { reject: 'MISSING_VALUE' };
    if (serialUses.get(pairOf(s.material_code, fold(s.serial_no)))! > 1) return { reject: 'DUPLICATE_SERIAL' };
    if (s.mac_address && macUses.get(fold(s.mac_address))! > 1) return { reject: 'DUPLICATE_MAC' };
    if (kind !== 'SERIALIZED') return { review: 'WRONG_KIND' };
    const status = Object.hasOwn(SERIAL_STATUS, s.status) ? SERIAL_STATUS[s.status] : null;
    if (!status) {
      note('serials.status', s.status);
      return { review: 'UNKNOWN_STATUS' };
    }
    if (s.location === 'installed') return status === 'GOOD' ? undefined : { review: 'INSTALLED_NOT_GOOD' };
    if (!locations.has(place(s.location))) {
      note('serials.location', s.location);
      return { review: 'UNKNOWN_LOCATION' };
    }
    if (status === 'GOOD') add(units, pairOf(s.material_code, place(s.location)), 1);
  });

  const reelUses = tally(input.reels.map((r) => r.reel_no && pairOf(r.material_code, fold(r.reel_no))));
  each('reels', 'id', (r) => {
    const kind = kinds.get(fold(r.material_code));
    if (!kind) return { reject: 'MISSING_REF' };
    if (!r.reel_no) return { reject: 'MISSING_VALUE' };
    if (reelUses.get(pairOf(r.material_code, fold(r.reel_no)))! > 1) return { reject: 'DUPLICATE_REEL' };
    const error = quantityError(r.total_meter) ?? quantityError(r.remaining_meter);
    const [total, remaining] = [Number(r.total_meter), Number(r.remaining_meter)];
    if (error === 'NEGATIVE' || error === 'OUT_OF_RANGE' || (!error && (total === 0 || remaining > total))) return { reject: 'REEL_OUT_OF_RANGE' };
    if (error) return { reject: error };
    if (kind !== 'REEL') return { review: 'WRONG_KIND' };
    if (r.location === 'installed') return { review: 'INSTALLED_REEL' };
    if (!locations.has(place(r.location))) {
      note('reels.location', r.location);
      return { review: 'UNKNOWN_LOCATION' };
    }
    add(units, pairOf(r.material_code, place(r.location)), remaining);
  });

  return { lines, rejected, needsReview, controls: checkControls(input, { lines, approved, kinds, units }), counts, unmapped };
}

function checkControls(
  input: StockInput,
  r: { lines: OpeningLine[]; approved: Map<string, number>; kinds: Map<string, MaterialKind>; units: Map<string, number> },
): ControlCheck[] {
  const controls: ControlCheck[] = [];
  const check = (name: ControlCheck['name'], key: string, expected: number, actual: number) =>
    controls.push({ name, key: key.replace('|', ' @ '), expected, actual, ok: expected === actual });

  // From the raw counters, so a rejected row still shows up as a difference.
  const total = new Map<string, number>();
  const parts = new Map<string, number>();
  for (const m of input.materials) {
    add(total, fold(m.code), counter(m.system_inventory));
    add(parts, fold(m.code), counter(m.available_for_request));
  }
  for (const a of input.allocations) if (total.has(fold(a.material_code))) add(parts, fold(a.material_code), counter(a.quantity));
  for (const [code, expected] of total) check('SYSTEM_INVENTORY_SUM', code, expected, parts.get(code)!);

  // Also pairs that have units but no balance.
  for (const pair of new Set([...r.approved.keys(), ...r.units.keys()])) {
    const kind = r.kinds.get(pair.slice(0, pair.lastIndexOf('|')));
    if (kind === 'BULK') continue;
    check(kind === 'REEL' ? 'REEL_METERS' : 'SERIAL_COUNT', pair, r.approved.get(pair) ?? 0, r.units.get(pair) ?? 0);
  }

  // The import and two reruns, in memory: each pair must end at its source amount.
  const ledger: OpeningLine[] = [];
  for (let pass = 0; pass < 3; pass++) ledger.push(...replay(r.lines, new Set(ledger.map((l) => l.sourceKey))).added);
  const sums = new Map<string, number>();
  for (const l of ledger) add(sums, `${l.materialCode}|${l.locationKey}`, l.quantity);
  for (const [pair, expected] of r.approved) check('LEDGER_SUM', pair, expected, sums.get(pair) ?? 0);
  return controls;
}

/** What a run would add when `existingKeys` were already imported. */
export function replay(lines: OpeningLine[], existingKeys: Set<string>): { added: OpeningLine[]; skipped: OpeningLine[] } {
  const seen = new Set(existingKeys);
  const added: OpeningLine[] = [];
  const skipped: OpeningLine[] = [];
  for (const line of lines) {
    (seen.has(line.sourceKey) ? skipped : added).push(line);
    seen.add(line.sourceKey);
  }
  return { added, skipped };
}
