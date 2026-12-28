import { Prisma } from '../generated/prisma/client.js';
import { MAX_IBAS_ROWS, netAmount, parseCsv, parseIbasCsv, parseIbasGrid } from './ibas-csv.js';

describe('parseCsv', () => {
  it('handles BOM, quotes, doubled quotes, embedded commas and newlines, CRLF, blank lines', () => {
    const text = '﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n"multi\nline",2\n';
    expect(parseCsv(text)).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
      ['multi\nline', '2'],
    ]);
  });

  it('stops at maxRows', () => {
    expect(() => parseCsv('a\n1\n2\n3\n', 3)).toThrow(/At most 2 rows per import/);
    expect(parseCsv('a\n1\n2\n', 3)).toHaveLength(3);
  });
});

describe('parseIbasCsv', () => {
  const file = 'AcctNo,Receipt No,Cash,Subscriber Name,VAT Group\n1001,OR-1,"1,500.50",Cruz,V\n1002,,200,Reyes,V\n';

  it('recognizes the compact subscriber header documented in the CRM schema', () => {
    expect(parseIbasCsv('Cash,SUBSCRIBERNAME\n100,Cruz\n')[0].subscriberName).toBe('Cruz');
  });

  it('maps legacy headers, parses amounts with thousands separators, keeps the raw row', () => {
    const [a, b] = parseIbasCsv(file);
    expect(a).toMatchObject({ accountNumber: '1001', receiptNumber: 'OR-1', subscriberName: 'Cruz', collectorName: null });
    expect(a.amount.toFixed(2)).toBe('1500.50');
    expect(a.raw).toEqual({ acctno: '1001', receipt_no: 'OR-1', cash: '1,500.50', subscriber_name: 'Cruz', vat_group: 'V' });
    expect(b.receiptNumber).toBeNull();
  });

  it('hashes the normalized row: column order and padding do not matter, values do', () => {
    const reordered = 'Cash,AcctNo,Receipt No,Subscriber Name,VAT Group\n" 1,500.50 ",1001,OR-1,Cruz,V\n';
    expect(parseIbasCsv(reordered)[0].rowHash).toBe(parseIbasCsv(file)[0].rowHash);
    const otherReceipt = 'Cash,AcctNo,Receipt No,Subscriber Name,VAT Group\n"1,500.50",1001,OR-2,Cruz,V\n';
    expect(parseIbasCsv(otherReceipt)[0].rowHash).not.toBe(parseIbasCsv(file)[0].rowHash);
  });

  it('rejects the whole file when an amount is bad or the amount column is missing', () => {
    expect(() => parseIbasCsv('Cash\n10\nabc\n12.345\n')).toThrow(/line 3, 4/);
    expect(() => parseIbasCsv('AcctNo\n1\n')).toThrow(/No amount column/);
    expect(() => parseIbasCsv('')).toThrow(/empty/);
  });

  it('refuses an amount the column cannot store (10 digits before the point)', () => {
    expect(() => parseIbasCsv('Cash\n1\n10000000000\n')).toThrow('Invalid amount on line 3');
    expect(() => parseIbasCsv('Cash\n-10000000000.00\n')).toThrow('Invalid amount on line 2');
    expect(parseIbasCsv('Cash\n"9,999,999,999.99"\n000000000012\n').map((r) => r.amount.toFixed(2))).toEqual(['9999999999.99', '12.00']);
  });

  it('limits the header, which is stored and hashed again with every row', () => {
    const wide = Array.from({ length: 101 }, (_, i) => (i ? `c${i}` : 'Cash')).join(',');
    expect(() => parseIbasCsv(`${wide}\n1\n`)).toThrow('At most 100 columns per import');
    expect(() => parseIbasCsv(`Cash,${'x'.repeat(2_000)}\n1,2\n`)).toThrow('At most 2000 characters in the header row');
  });

  it('gives the same rows and hashes through parseIbasGrid', () => {
    const text = 'AcctNo,Receipt No,Cash\n1001,OR-1,"1,500.50"\n';
    expect(parseIbasGrid(parseCsv(text))).toEqual(parseIbasCsv(text));
  });

  it('keeps the row-limit message', () => {
    const rows = Array.from({ length: MAX_IBAS_ROWS + 1 }, () => '1').join('\n');
    expect(() => parseIbasCsv(`Cash\n${rows}\n`)).toThrow(`At most ${MAX_IBAS_ROWS} rows per import`);
  });
});

describe('netAmount', () => {
  const d = (v: string) => new Prisma.Decimal(v);
  it('deducts EWT on the VAT-exclusive base, rounded to centavos', () => {
    expect(netAmount(d('1120.00'), 2).toFixed(2)).toBe('1100.00');
    expect(netAmount(d('1120.00'), 7).toFixed(2)).toBe('1050.00');
    // 1.36 × 7 / 112 is exactly 8.5 centavos of withholding.
    expect(netAmount(d('1.36'), 7).toFixed(2)).toBe('1.27');
    // 999 / 1.12 × 2% = 17.839… → 17.84
    expect(netAmount(d('999.00'), 2).toFixed(2)).toBe('981.16');
    expect(netAmount(d('999.00'), null).toFixed(2)).toBe('999.00');
  });
});
