import { createHash } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import { IbasCsvError, parseCsv } from './csv.js';

export { IbasCsvError, parseCsv };

export const MAX_IBAS_ROWS = 50_000;
export const MAX_IBAS_COLUMNS = 100;
/** The header is stored and hashed again with every row, so its size multiplies by the row count. */
const MAX_HEADER_CHARS = 2_000;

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

/**
 * The amount as the same text whether it came from a CSV or an Excel cell: "100.50" and "1,234.50" read as 100.5 and 1234.5.
 * Only decimals change; whole numbers keep their digits. Applied to the amount column alone: in other columns (a reference such
 * as 12.10 against 12.1) it would merge two different rows.
 */
const hashText = (value: string) => {
  const plain = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(value) ? value.replace(/,/g, '') : value;
  return /^-?\d+\.\d+$/.test(plain) ? plain.replace(/\.?0+$/, '') : plain;
};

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

  const amountKey = names[idx.amount] || `column_${idx.amount + 1}`;
  const bad: number[] = [];
  const rows = lines.map((cells, n) => {
    const raw = Object.fromEntries(names.map((name, i) => [name || `column_${i + 1}`, (cells[i] ?? '').trim()]));
    const text = (i: number) => (i >= 0 && cells[i]?.trim()) || null;
    const amount = (cells[idx.amount] ?? '').trim().replace(/,/g, '');
    if (!MONEY.test(amount)) bad.push(n + 2);
    return {
      rowHash: createHash('sha256').update(JSON.stringify(Object.entries(raw).map(([k, v]) => [k, k === amountKey ? hashText(v) : v]).sort(([a], [b]) => a.localeCompare(b)))).digest('hex'),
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
