import { createHash } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';

export const MAX_IBAS_ROWS = 50_000;
export const MAX_IBAS_COLUMNS = 100;
/** The header is stored and hashed again with every row, so its size multiplies by the row count. */
const MAX_HEADER_CHARS = 2_000;

export class IbasCsvError extends Error {}

/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF, optional UTF-8 BOM. Blank lines are dropped. `maxRows` counts the header. */
export function parseCsv(text: string, maxRows = Infinity): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const endRow = () => {
    row.push(field);
    if (row.some((f) => f !== '')) rows.push(row);
    if (rows.length > maxRows) throw new IbasCsvError(`At most ${maxRows - 1} rows per import`);
    row = [];
    field = '';
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (s[i + 1] === '"') field += s[++i];
      else quoted = false;
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      endRow();
    } else {
      field += c;
    }
  }
  endRow();
  return rows;
}

const normalize = (header: string) => header.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

// shortcut: header aliases from the legacy audit_trail_collections columns; confirm against a real IBAS export and add its headers.
const COLUMNS = {
  amount: ['cash', 'amount', 'amount_paid'],
  accountNumber: ['acctno', 'account_no', 'account_number', 'complete_acctno'],
  receiptNumber: ['receipt_no', 'receipt_number', 'or_no', 'or_number'],
  subscriberName: ['subscriber_name', 'subscribername', 'name'],
  collectorName: ['collector_name', 'collector'],
  paymentMethod: ['payment_method'],
} as const;

export interface IbasRow {
  rowHash: string;
  amount: Prisma.Decimal;
  accountNumber: string | null;
  receiptNumber: string | null;
  subscriberName: string | null;
  collectorName: string | null;
  paymentMethod: string | null;
  raw: Record<string, string>;
}

/** What ibas_audit_rows.amount, numeric(12, 2), can store. */
const MONEY = /^-?0*\d{1,10}(\.\d{1,2})?$/;

export const parseIbasCsv = (text: string): IbasRow[] => parseIbasGrid(parseCsv(text, MAX_IBAS_ROWS + 1));

/** Parses an IBAS audit-trail export. All or nothing: any bad row fails the whole file, naming the rows (CRM D20). */
export function parseIbasGrid(grid: string[][]): IbasRow[] {
  const [header, ...lines] = grid;
  if (!header) throw new IbasCsvError('The file is empty');
  if (lines.length > MAX_IBAS_ROWS) throw new IbasCsvError(`At most ${MAX_IBAS_ROWS} rows per import`);
  if (header.length > MAX_IBAS_COLUMNS) throw new IbasCsvError(`At most ${MAX_IBAS_COLUMNS} columns per import`);
  if (header.join('').length > MAX_HEADER_CHARS) throw new IbasCsvError(`At most ${MAX_HEADER_CHARS} characters in the header row`);
  const names = header.map(normalize);
  const col = (aliases: readonly string[]) => names.findIndex((n) => aliases.includes(n));
  const idx = Object.fromEntries(Object.entries(COLUMNS).map(([k, aliases]) => [k, col(aliases)])) as Record<keyof typeof COLUMNS, number>;
  if (idx.amount < 0) throw new IbasCsvError(`No amount column (expected one of: ${COLUMNS.amount.join(', ')})`);

  const bad: number[] = [];
  const rows = lines.map((cells, n) => {
    const raw = Object.fromEntries(names.map((name, i) => [name || `column_${i + 1}`, (cells[i] ?? '').trim()]));
    const text = (i: number) => (i >= 0 && cells[i]?.trim()) || null;
    const amount = (cells[idx.amount] ?? '').trim().replace(/,/g, '');
    if (!MONEY.test(amount)) bad.push(n + 2);
    return {
      rowHash: createHash('sha256').update(JSON.stringify(Object.entries(raw).sort(([a], [b]) => a.localeCompare(b)))).digest('hex'),
      amount: MONEY.test(amount) ? new Prisma.Decimal(amount) : new Prisma.Decimal(0),
      accountNumber: text(idx.accountNumber),
      receiptNumber: text(idx.receiptNumber),
      subscriberName: text(idx.subscriberName),
      collectorName: text(idx.collectorName),
      paymentMethod: text(idx.paymentMethod),
      raw,
    };
  });
  if (bad.length) throw new IbasCsvError(`Invalid amount on line ${bad.slice(0, 20).join(', ')}${bad.length > 20 ? '…' : ''}`);
  return rows;
}

/** Net of expanded withholding tax, computed on the VAT-exclusive base: amount − round(amount / 1.12 × rate / 100, 2). */
export function netAmount(amount: Prisma.Decimal, ewtRate: number | null | undefined): Prisma.Decimal {
  if (!ewtRate) return amount;
  return amount.minus(amount.times(ewtRate).div(112).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP));
}
