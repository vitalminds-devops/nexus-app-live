import { allocation, map, material, reel, serial, stock } from './fixtures.js';
import { applyStockRules, replay } from './stock-rules.js';
import type { Rejection } from './types.js';

type Input = ReturnType<typeof stock>;
const run = (change: (s: Input) => void = () => {}, m = map) => {
  const input = stock();
  change(input);
  return applyStockRules(input, m);
};
const reasons = (list: Rejection[]) => list.map((r) => `${r.table} ${r.key} ${r.reason}`).sort();
const failed = (r: ReturnType<typeof run>) => r.controls.filter((c) => !c.ok).map(({ name, key, expected, actual }) => ({ name, key, expected, actual }));
const amounts = (r: ReturnType<typeof run>) => Object.fromEntries(r.lines.map((l) => [l.sourceKey, l.quantity]));

describe('applyStockRules', () => {
  it('opens one line per positive material and location', () => {
    const r = run();
    expect(amounts(r)).toEqual({
      'OPENING|bulk-01|7': 4, 'OPENING|bulk-01|main': 10, 'OPENING|reel-01|7': 2000, 'OPENING|reel-01|main': 1500, 'OPENING|ser-01|7': 1, 'OPENING|ser-01|main': 2,
    });
    expect(r.rejected).toEqual([]);
    expect(r.needsReview).toEqual([]);
    expect(failed(r)).toEqual([]);
    expect(new Set(r.controls.map((c) => c.name))).toEqual(new Set(['SYSTEM_INVENTORY_SUM', 'SERIAL_COUNT', 'REEL_METERS', 'LEDGER_SUM']));
  });

  it('rejects a material whose type or status is not in the map, and everything that points to it', () => {
    const r = run((s) => {
      s.materials[0].type = 'constructor';
      s.materials[2].status = '';
    });
    expect(reasons(r.rejected)).toEqual([
      'allocations 1 MISSING_REF', 'allocations 3 MISSING_REF', 'allocations 4 MISSING_REF', 'allocations 6 MISSING_REF',
      'materials BULK-01 UNMAPPED_STATUS', 'materials SER-01 UNMAPPED_TYPE',
      ...[1, 2, 3, 4, 5].map((i) => `serials ${i} MISSING_REF`),
    ]);
    expect(r.unmapped).toEqual({ 'materials.status (blank)': 1, 'materials.type constructor': 1 });
    expect(r.lines.every((l) => l.materialCode === 'reel-01')).toBe(true);
  });

  it('rejects quantities that are negative, fractional, missing or too large, and keeps the material usable', () => {
    const r = run((s) => {
      s.materials[2] = material('BULK-01', 'kind-b', -1, 3);
      s.allocations[1].quantity = '1.5';
      s.allocations[4].quantity = '';
      s.allocations[5].quantity = '3000000000';
    });
    expect(reasons(r.rejected)).toEqual(['allocations 2 NON_INTEGER', 'allocations 5 MISSING_VALUE', 'allocations 6 OUT_OF_RANGE', 'materials BULK-01 NEGATIVE']);
    expect(amounts(r)).toMatchObject({ 'OPENING|bulk-01|7': 4 });
    expect(amounts(r)).not.toHaveProperty('OPENING|bulk-01|main');
    expect(run((s) => { s.allocations[2].quantity = '4.00'; }).rejected).toEqual([]);
  });

  it('rejects every row of a duplicate pair, material or legacy id', () => {
    const pair = run((s) => s.allocations.push(allocation(9, 'Bulk-01', '7', -3)));
    expect(reasons(pair.rejected)).toEqual(['allocations 3 DUPLICATE_PAIR', 'allocations 9 DUPLICATE_PAIR']);
    expect(amounts(pair)).not.toHaveProperty('OPENING|bulk-01|7');

    const code = run((s) => s.materials.push(material('bulk-01', 'kind-b', 1, 1)));
    expect(reasons(code.rejected).filter((x) => x.startsWith('materials'))).toEqual(['materials BULK-01 DUPLICATE_KEY', 'materials bulk-01 DUPLICATE_KEY']);
    expect(code.lines.some((l) => l.materialCode === 'bulk-01')).toBe(false);

    const id = run((s) => s.serials.push(serial(1, 'SER-01', '7', 'Good', { serial_no: 'OTHER' })));
    expect(reasons(id.rejected)).toEqual(['serials 1 DUPLICATE_KEY', 'serials 1 DUPLICATE_KEY']);
  });

  it('merges main into a named location: its zero row is ignored, a non-zero one is a conflict', () => {
    const merged = { ...map, mainLocationId: '8' };
    const ok = run(undefined, merged);
    expect(amounts(ok)).toMatchObject({ 'OPENING|bulk-01|8': 10, 'OPENING|ser-01|8': 2 });
    expect(ok.rejected).toEqual([]);
    expect(failed(ok)).toEqual([]);
    const clash = run((s) => { s.allocations[5].quantity = '1'; }, merged);
    expect(reasons(clash.rejected)).toEqual(['allocations 6 DUPLICATE_PAIR', 'materials BULK-01 DUPLICATE_PAIR']);
    expect(reasons(run(undefined, { ...map, mainLocationId: '99' }).rejected)).toContain('materials BULK-01 MISSING_REF');
  });

  it('rejects orphan references and reviews locations Nexus could not tell apart', () => {
    const r = run((s) => {
      s.allocations.push(allocation(9, 'NOPE', '7', 1), allocation(10, 'BULK-01', '99', 1));
      s.locations.push({ id: '9', name: 'LOCATION EIGHT' }, { id: '10', name: '' });
    });
    expect(reasons(r.rejected)).toEqual([
      'allocations 10 MISSING_REF', 'allocations 4 MISSING_REF', 'allocations 5 MISSING_REF', 'allocations 6 MISSING_REF', 'allocations 9 MISSING_REF', 'locations 10 MISSING_VALUE',
    ]);
    expect(reasons(r.needsReview)).toEqual(['locations 8 DUPLICATE_NAME', 'locations 9 DUPLICATE_NAME']);
  });

  it('SYSTEM_INVENTORY_SUM compares the raw counters, also of rejected rows', () => {
    expect(failed(run((s) => { s.materials[2].system_inventory = '15'; }))).toEqual([{ name: 'SYSTEM_INVENTORY_SUM', key: 'bulk-01', expected: 15, actual: 14 }]);
    expect(failed(run((s) => { s.materials[2] = material('BULK-01', 'not mapped', -1, 3); }))).toEqual([]);
    expect(failed(run((s) => { s.materials[2].system_inventory = ''; }))[0].name).toBe('SYSTEM_INVENTORY_SUM');
  });

  it('SERIAL_COUNT counts only GOOD serials at that location', () => {
    const r = run((s) => {
      s.materials[0] = material('SER-01', 'kind-s', 3, 4);
      s.serials.push(serial(6, 'SER-01', 'main', 'Pulled Out'), serial(7, 'SER-01', 'main', 'Terminated Subscriber'));
    });
    expect(failed(r)).toEqual([{ name: 'SERIAL_COUNT', key: 'ser-01 @ main', expected: 3, actual: 2 }]);
    // Units at a place without a balance must not pass unseen.
    expect(failed(run((s) => s.serials.push(serial(6, 'SER-01', '8'))))).toEqual([{ name: 'SERIAL_COUNT', key: 'ser-01 @ 8', expected: 0, actual: 1 }]);
  });

  it('REEL_METERS compares the balance with the remaining meters', () => {
    expect(failed(run((s) => { s.reels[0].remaining_meter = '1400'; }))).toEqual([{ name: 'REEL_METERS', key: 'reel-01 @ main', expected: 1500, actual: 1400 }]);
    expect(failed(run((s) => s.reels.push(reel(3, 'REEL-01', '8', 100, 40))))).toEqual([{ name: 'REEL_METERS', key: 'reel-01 @ 8', expected: 0, actual: 40 }]);
  });

  it('rejects impossible and duplicate reels, and reviews installed ones', () => {
    const r = run((s) => s.reels.push(
      reel(3, 'REEL-01', '8', 100, 101), reel(4, 'REEL-01', '8', 0, 0), reel(5, 'REEL-01', '8', 100, -1), reel(6, 'REEL-01', '8', 100, ''),
      reel(7, 'REEL-01', '8', 5, 5, { reel_no: 'dup' }), reel(8, 'reel-01', '8', 5, 5, { reel_no: 'DUP' }),
      reel(9, 'REEL-01', 'installed', 100, 50), reel(10, 'BULK-01', '8', 100, 50), reel(11, 'REEL-01', '8', 5, 5, { reel_no: '' }),
    ));
    expect(reasons(r.rejected)).toEqual([
      'reels 11 MISSING_VALUE', 'reels 3 REEL_OUT_OF_RANGE', 'reels 4 REEL_OUT_OF_RANGE', 'reels 5 REEL_OUT_OF_RANGE', 'reels 6 MISSING_VALUE', 'reels 7 DUPLICATE_REEL', 'reels 8 DUPLICATE_REEL',
    ]);
    expect(reasons(r.needsReview)).toEqual(['reels 10 WRONG_KIND', 'reels 9 INSTALLED_REEL']);
  });

  it('rejects duplicate serials and MACs in any case, but not blank MACs or the same number on another material', () => {
    const r = run((s) => {
      s.materials.push(material('SER-02', 'kind-s', 0, 0));
      s.serials.push(
        serial(6, 'SER-01', 'installed', 'Good', { serial_no: 'sn-1' }), serial(7, 'SER-02', 'installed', 'Good', { serial_no: 'SN-2' }),
        serial(8, 'SER-01', 'installed', 'Good', { mac_address: 'AA:BB' }), serial(9, 'SER-02', 'installed', 'Good', { mac_address: 'aa:bb' }),
        serial(10, 'SER-01', 'installed', 'Good', { serial_no: '' }),
      );
    });
    expect(reasons(r.rejected)).toEqual(['serials 1 DUPLICATE_SERIAL', 'serials 10 MISSING_VALUE', 'serials 6 DUPLICATE_SERIAL', 'serials 8 DUPLICATE_MAC', 'serials 9 DUPLICATE_MAC']);
  });

  it('sends every serial status or location the audit does not name to review', () => {
    const r = run((s) => s.serials.push(
      serial(6, 'SER-01', 'main', 'good'), serial(7, 'SER-01', 'main', ''), serial(8, 'SER-01', '99'), serial(9, 'SER-01', ''),
      serial(10, 'SER-01', 'installed', 'Defective'), serial(11, 'BULK-01', 'main'),
    ));
    expect(r.rejected).toEqual([]);
    expect(reasons(r.needsReview)).toEqual([
      'serials 10 INSTALLED_NOT_GOOD', 'serials 11 WRONG_KIND', 'serials 6 UNKNOWN_STATUS', 'serials 7 UNKNOWN_STATUS', 'serials 8 UNKNOWN_LOCATION', 'serials 9 UNKNOWN_LOCATION',
    ]);
    expect(r.unmapped).toEqual({ 'serials.location (blank)': 1, 'serials.location 99': 1, 'serials.status (blank)': 1, 'serials.status good': 1 });
    expect(failed(r)).toEqual([]);
  });

  it.each(['', '8'])('reviews other spellings of main, whatever main maps to (%j)', (mainLocationId) => {
    const r = run((s) => {
      s.serials.push(serial(6, 'SER-01', 'Main'));
      s.reels.push(reel(3, 'REEL-01', 'MAIN', 100, 50));
      s.allocations.push(allocation(9, 'BULK-01', 'Main', 0));
    }, { ...map, mainLocationId });
    expect(reasons(r.needsReview)).toEqual(['reels 3 UNKNOWN_LOCATION', 'serials 6 UNKNOWN_LOCATION']);
    expect(reasons(r.rejected)).toEqual(['allocations 9 MISSING_REF']);
    expect(r.unmapped).toEqual({ 'serials.location Main': 1, 'reels.location MAIN': 1 });
    expect(failed(r)).toEqual([]);
  });

  it('opening keys are stable and replay adds nothing', () => {
    const first = run();
    const shuffled = run((s) => Object.values(s).forEach((rows) => rows.reverse()));
    expect(amounts(shuffled)).toEqual(amounts(first));

    const once = replay(first.lines, new Set());
    expect(once).toEqual({ added: first.lines, skipped: [] });
    const keys = new Set(once.added.map((l) => l.sourceKey));
    expect(replay(shuffled.lines, keys)).toEqual({ added: [], skipped: shuffled.lines });
    expect(replay([...first.lines, ...first.lines], new Set()).added).toEqual(first.lines);
    expect(first.controls.filter((c) => c.name === 'LEDGER_SUM')).toHaveLength(6);
  });

  it('counts every row once', () => {
    const r = run((s) => {
      s.materials[2] = material('BULK-01', 'kind-b', -1, 3);
      s.serials.push(serial(6, 'SER-01', '99'), serial(7, 'NOPE', 'main'));
      s.reels.push(reel(3, 'REEL-01', 'installed', 5, 5));
    });
    expect(r.counts).toEqual({
      materials: { input: 3, accepted: 2, rejected: 1, review: 0 },
      locations: { input: 2, accepted: 2, rejected: 0, review: 0 },
      allocations: { input: 6, accepted: 6, rejected: 0, review: 0 },
      serials: { input: 7, accepted: 5, rejected: 1, review: 1 },
      reels: { input: 3, accepted: 2, rejected: 0, review: 1 },
    });
  });
});
