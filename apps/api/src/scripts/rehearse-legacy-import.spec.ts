import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { customers, map, stock } from './rehearsal/fixtures.js';
import type { Row } from './rehearsal/types.js';

const csv = (rows: Row[]) => [Object.keys(rows[0]).join(','), ...rows.map((r) => Object.values(r).map((v) => `"${v}"`).join(','))].join('\n');

describe('rehearse-legacy-import', () => {
  let dir: string;
  const argv = process.argv;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'rehearsal-'));
    const { crmSubscribers, crmClients, invSubscribers } = customers();
    const files = { ...stock(), crm_subscribers: crmSubscribers, crm_clients: crmClients, inv_subscribers: invSubscribers };
    for (const [name, rows] of Object.entries(files)) await writeFile(join(dir, `${name}.csv`), csv(rows));
    await writeFile(join(dir, 'map.json'), JSON.stringify(map));
  });
  afterEach(async () => {
    process.argv = argv;
    process.exitCode = undefined;
    vi.restoreAllMocks();
    await rm(dir, { recursive: true });
  });

  async function cli(...args: string[]) {
    const out: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((s: string) => void out.push(s));
    process.argv = ['node', 'rehearse-legacy-import.js', ...args];
    vi.resetModules();
    await import('./rehearse-legacy-import.js');
    return { text: out.join('\n'), code: process.exitCode ?? 0 };
  }

  it('prints the report and exits 0, also when a control fails', async () => {
    const ok = await cli('--dir', dir, '--map', join(dir, 'map.json'));
    expect(ok.text).toContain('synthetic rules rehearsal, not real data');
    expect(ok.text).toContain('Failed controls: 0');
    expect(ok.code).toBe(0);
    const s = stock();
    s.materials[2].system_inventory = '99';
    await writeFile(join(dir, 'materials.csv'), csv(s.materials));
    const failed = await cli('--dir', dir, '--map', join(dir, 'map.json'), '--snapshot-label', 'copy one');
    expect(failed).toMatchObject({ code: 0 });
    expect(failed.text).toContain('Failed controls: 1');
    expect(failed.text).toContain('copy one');
  });

  it('exits 1 after the full report when the map lacks a value the data holds', async () => {
    const r = await cli('--dir', dir);
    expect(r.code).toBe(1);
    expect(r.text).toContain('materials.type kind-s: 1');
    expect(r.text).toContain('Values without a mapping');
  });

  it('skips a rule set whose file or header is missing, and says which', async () => {
    await rm(join(dir, 'reels.csv'));
    await writeFile(join(dir, 'crm_clients.csv'), 'id,first_name\n1,Ana');
    const r = await cli('--dir', dir, '--map', join(dir, 'map.json'));
    expect(r.text).toContain('reels.csv: file not found');
    expect(r.text).toContain('crm_clients.csv: missing or repeated headers: account_number, middle_name, last_name');
    expect(r.text).toContain('Stock: not run');
    expect(r.text).toContain('Customers: not run');
    expect(r.code).toBe(1);
  });

  it('exits 1 on input it cannot read', async () => {
    expect((await cli()).code).toBe(1);
    await writeFile(join(dir, 'locations.csv'), 'id,name\n7,North, main road');
    expect(await cli('--dir', dir)).toMatchObject({ code: 1, text: expect.stringContaining('locations.csv: Row 1 has more values') });
    await writeFile(join(dir, 'locations.csv'), 'id,name\n7,"North\n8,South');
    expect(await cli('--dir', dir)).toMatchObject({ code: 1, text: expect.stringContaining('locations.csv: Line 2: a quoted value is never closed') });
    await writeFile(join(dir, 'map.json'), '{"materialType":{"x":"CABLE"}}');
    const r = await cli('--dir', dir, '--map', join(dir, 'map.json'));
    expect(r).toMatchObject({ code: 1, text: expect.stringContaining('materialType') });
  });
});
