// Applies the stock and customer-merge rules to a legacy export and prints a report. It writes nothing and has no database:
//   node dist/scripts/rehearse-legacy-import.js --dir <folder of CSVs> [--map <json>] [--snapshot-label <text>]
// Designs: docs/plan/STOCK-OPENING-IMPORTER.md and docs/plan/CUSTOMER-MERGE-IMPORTER.md.
// Exit code 1: unreadable input, nothing could run, or the data holds a value the map lacks. A failed control is a finding: 0.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { mergeCustomers } from './rehearsal/customer-merge.js';
import { buildReport, renderReport } from './rehearsal/report.js';
import { parseLegacyMap, rowsFromCsv } from './rehearsal/snapshot.js';
import { applyStockRules } from './rehearsal/stock-rules.js';
import type { Row } from './rehearsal/types.js';

const STOCK = {
  materials: ['code', 'type', 'status', 'system_inventory', 'available_for_request'],
  allocations: ['id', 'location_id', 'material_code', 'quantity'],
  locations: ['id', 'name'],
  serials: ['id', 'material_code', 'serial_no', 'mac_address', 'status', 'location'],
  reels: ['id', 'material_code', 'reel_no', 'total_meter', 'remaining_meter', 'location'],
};
const CUSTOMERS = {
  crm_subscribers: ['id', 'client_id', 'account_number', 'subscriber_name', 'subscriber_status_code'],
  crm_clients: ['id', 'account_number', 'first_name', 'middle_name', 'last_name'],
  inv_subscribers: ['id', 'account_number', 'name'],
};

/** The rows of every file, or null after saying what is missing. */
async function load<T extends string>(dir: string, files: Record<T, string[]>): Promise<Record<T, Row[]> | null> {
  const out = {} as Record<T, Row[]>;
  let complete = true;
  for (const [name, required] of Object.entries(files) as [T, string[]][]) {
    let file: ReturnType<typeof rowsFromCsv>;
    try {
      // fatal: a file that is not UTF-8 must stop the run, not turn letters into replacement marks.
      file = rowsFromCsv(new TextDecoder('utf-8', { fatal: true }).decode(await readFile(join(dir, `${name}.csv`))), required);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error(`${name}.csv: ${(e as Error).message}`, { cause: e });
      console.log(`${name}.csv: file not found`);
      complete = false;
      continue;
    }
    if (file.missing.length) {
      console.log(`${name}.csv: missing or repeated headers: ${file.missing.join(', ')}`);
      complete = false;
    }
    out[name] = file.rows;
  }
  return complete ? out : null;
}

try {
  const { values } = parseArgs({ options: { dir: { type: 'string' }, map: { type: 'string' }, 'snapshot-label': { type: 'string' } } });
  if (!values.dir) throw new Error('--dir <folder of CSVs> is required');
  const map = parseLegacyMap(values.map ? await readFile(values.map, 'utf8') : '{}');
  const stockRows = await load(values.dir, STOCK);
  const customerRows = await load(values.dir, CUSTOMERS);
  const stock = stockRows && applyStockRules(stockRows, map);
  const merge = customerRows && mergeCustomers(
    { crmSubscribers: customerRows.crm_subscribers, crmClients: customerRows.crm_clients, invSubscribers: customerRows.inv_subscribers }, map);
  console.log(renderReport(buildReport(stock, merge, { snapshotLabel: values['snapshot-label'] })));

  const unmapped = Object.keys(stock?.unmapped ?? {}).some((k) => k.startsWith('materials.')) || merge?.customers.some((c) => c.reasons.includes('UNMAPPED_STATUS'));
  if (unmapped) console.log('The data holds values without a mapping: complete the --map file with the owner.');
  if (unmapped || (!stock && !merge)) process.exitCode = 1;
} catch (e) {
  console.log(`Rehearsal stopped: ${(e as Error).message}`);
  process.exitCode = 1;
}
