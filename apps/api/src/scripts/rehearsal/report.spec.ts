import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { mergeCustomers } from './customer-merge.js';
import { customers, invSubscriber, map, material, reel, serial, stock, subscriber } from './fixtures.js';
import { buildReport, renderReport } from './report.js';
import { applyStockRules } from './stock-rules.js';

const stockResult = () => {
  const s = stock();
  s.materials.push(material('BULK-02', 'unknown', 1, 2));
  s.materials[2].system_inventory = '15';
  s.serials.push(serial(6, 'SER-01', '99'), serial(7, 'SER-01', '8'));
  s.reels.push(reel(3, 'REEL-01', '8', 100, 101));
  return applyStockRules(s, map);
};
const mergeResult = () => {
  const c = customers();
  c.crmSubscribers.push(subscriber(3, 'A-3', 'Private Person', 'APL', '1'), { ...subscriber(0, '', 'No Id'), id: '' });
  c.invSubscribers.push(invSubscriber(2, 'SECRET-77', 'Ben Reyes'));
  return mergeCustomers(c, map);
};

describe('buildReport', () => {
  it('shows counts, rejected and needs-review rows with reasons, and failed controls with both numbers', () => {
    const r = buildReport(stockResult(), mergeResult(), {});
    const text = renderReport(r);
    expect(r.failures).toBe(3);
    for (const line of [
      'materials: input 4 = accepted 3 + rejected 1 + review 0',
      'materials BULK-02: UNMAPPED_TYPE',
      'reels 3: REEL_OUT_OF_RANGE',
      'serials 6: UNKNOWN_LOCATION',
      'SYSTEM_INVENTORY_SUM: 4 checked, 2 failed',
      'FAILED bulk-01: expected 15, actual 14',
      'SERIAL_COUNT: 3 checked, 1 failed',
      'FAILED ser-01 @ 8: expected 0, actual 1',
      'REEL_METERS: 2 checked, 0 failed',
      'LEDGER_SUM: 6 checked, 0 failed',
      'materials.type unknown: 1',
      'crmSubscribers: input 4 = created 3 + merged 0 + rejected 1; flagged for review 1',
      'crm_subscribers (blank): MISSING_KEY',
      'INVENTORY:subscribers:2: NAME_ONLY_CANDIDATE; compare with CRM:subscribers:2',
      'APL: 1',
      'Clients with more than one subscriber (Q0007-2): 1',
    ]) expect(text).toContain(line);
  });

  it('never prints names or account numbers', () => {
    const text = renderReport(buildReport(null, mergeResult(), {}));
    for (const secret of ['Private', 'Reyes', 'SECRET', 'A-1']) expect(text).not.toContain(secret);
  });

  it('counts reconcile', () => {
    const [s, m] = [stockResult(), mergeResult()];
    const input = stock();
    expect(s.counts.serials.input).toBe(input.serials.length + 2);
    for (const c of Object.values(s.counts)) expect(c.input).toBe(c.accepted + c.rejected + c.review);
    for (const c of Object.values(m.counts)) expect(c.input).toBe(c.created + c.merged + c.rejected);
    expect(s.rejected).toHaveLength(Object.values(s.counts).reduce((n, c) => n + c.rejected, 0));
    expect(s.needsReview).toHaveLength(Object.values(s.counts).reduce((n, c) => n + c.review, 0));
    expect(m.crosswalk).toHaveLength(Object.values(m.counts).reduce((n, c) => n + c.created + c.merged, 0));
  });

  it('says it is synthetic unless the snapshot is named, and names what did not run', () => {
    expect(buildReport(null, null, {}).banner).toContain('synthetic rules rehearsal, not real data');
    const labelled = buildReport(null, null, { snapshotLabel: 'copy of 1 March' });
    expect(labelled.banner).toContain('copy of 1 March');
    expect(labelled.banner).not.toContain('synthetic');
    expect(renderReport(labelled)).toContain('Stock: not run');
    expect(renderReport(labelled)).toContain('Customers: not run');
  });
});

it('no-write guard: nothing the harness loads can write a file or reach a database', () => {
  const scripts = join(import.meta.dirname, '..');
  const todo = [
    join(scripts, 'rehearse-legacy-import.ts'),
    ...readdirSync(import.meta.dirname).filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts')).map((f) => join(import.meta.dirname, f)),
  ];
  const seen = new Set<string>();
  const packages = new Set<string>();
  while (todo.length) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    expect(source, file).not.toMatch(/generated\/prisma|@prisma|PrismaClient|from 'pg'|writeFile|appendFile|createWriteStream|\brm\(|unlink|\bimport\(|require\(/);
    // Follow every relative import, so a shared helper cannot bring a client in.
    for (const [, from] of source.matchAll(/(?:from|import) '([^']+)'/g)) {
      if (!from.startsWith('.')) packages.add(from);
      else {
        const next = join(dirname(file), from.replace(/\.js$/, '.ts'));
        expect(existsSync(next), next).toBe(true);
        todo.push(next);
      }
    }
  }
  expect([...packages].sort()).toEqual(['@nexus/shared', 'node:fs/promises', 'node:path', 'node:util']);
  expect([...seen].some((f) => f.endsWith('csv.ts'))).toBe(true);
});
