import ExcelJS from 'exceljs';
import { crc32, deflateRawSync } from 'node:zlib';
import { XLSX } from '../files/sniff.js';
import { parseIbasCsv } from './ibas-csv.js';
import { normalizeCell, parseIbasUpload, readXlsxGrid } from './ibas-xlsx.js';

const book = async (...sheets: unknown[][][]) => {
  const b = new ExcelJS.Workbook();
  sheets.forEach((rows, i) => b.addWorksheet(`s${i + 1}`).addRows(rows));
  return Buffer.from(await b.xlsx.writeBuffer());
};

/** A ZIP with the parts in the given order, so tests control what Excel, ExcelJS and a hostile writer may do. */
function zip(parts: [name: string, body: string][], declaredSize?: number) {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, body] of parts) {
    const raw = Buffer.from(body);
    const data = deflateRawSync(raw);
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0);
    fields.writeUInt16LE(8, 4);
    fields.writeUInt32LE(crc32(raw), 10);
    fields.writeUInt32LE(data.length, 14);
    fields.writeUInt32LE(declaredSize ?? raw.length, 18);
    fields.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), fields, Buffer.from(name), data]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), fields, tail, Buffer.from(name));
    locals.push(local);
    offset += local.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1');
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const sheet = (rows: string) => `<worksheet xmlns="${MAIN}"><sheetData>${rows}</sheetData></worksheet>`;
const cash = (n: number) => sheet(`<row r="1"><c r="A1" t="inlineStr"><is><t>Cash</t></is></c></row><row r="2"><c r="A2"><v>${n}</v></c></row>`);
/** Tab order is rId2 then rId1. */
const workbook: [string, string] = ['xl/workbook.xml',
  `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="First tab" sheetId="2" r:id="rId2"/><sheet name="Second tab" sheetId="1" r:id="rId1"/></sheets></workbook>`];
const rels: [string, string] = ['xl/_rels/workbook.xml.rels',
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/worksheet" Target="/xl/worksheets/sheet2.xml"/></Relationships>`];

describe('normalizeCell', () => {
  it.each([
    [1500.5, '1500.5'], [0.1 + 0.2, '0.3'], [1e21, '1000000000000000000000'], [100, '100'], [0, '0'], [Number.NaN, ''],
    ['00123', '00123'], [true, 'TRUE'], [null, ''], [undefined, ''],
    [new Date('2026-11-01T00:00:00Z'), '2026-11-01'], [new Date('2026-11-01T08:30:15Z'), '2026-11-01 08:30:15'],
    [new Date('2026-11-01T08:30:14.999Z'), '2026-11-01 08:30:15'],
    [{ formula: 'A1*2', result: 3001 }, '3001'], [{ formula: 'A1*2' }, ''], [{ formula: '', result: 0 }, '0'],
    [{ richText: [{ text: '10' }, { text: '0.50' }] }, '100.50'],
    [{ text: 'Cruz', hyperlink: 'mailto:c@x.test' }, 'Cruz'], [{ error: '#N/A' }, '#N/A'],
  ])('normalizes %j to %j', (value, expected) => expect(normalizeCell(value as ExcelJS.CellValue)).toBe(expected));
});

describe('readXlsxGrid', () => {
  it('reads the first worksheet, drops blank rows, pads short rows', async () => {
    const bytes = await book([['AcctNo', 'Cash'], [1001, 1500.5], [], ['1002']], [['Nope']]);
    expect(await readXlsxGrid(bytes)).toEqual([['AcctNo', 'Cash'], ['1001', '1500.5'], ['1002', '']]);
  });

  it('reads dates, formulas, rich text and errors from a written workbook', async () => {
    const at = new Date('2026-11-01T08:30:15Z');
    const bytes = await book([
      ['Date', 'At', 'Sum', 'Zero', 'Rich', 'Bad'],
      [new Date('2026-11-01T00:00:00Z'), at, { formula: '1+2', result: 3 }, { formula: '1-1', result: 0 }, { richText: [{ text: 'Cr' }, { text: 'uz' }] }, { error: '#N/A' }],
    ]);
    expect((await readXlsxGrid(bytes))[1]).toEqual(['2026-11-01', '2026-11-01 08:30:15', '3', '0', 'Cruz', '#N/A']);
  });

  it('reads the cached result of a filled-down shared formula', async () => {
    const rows = '<row r="1"><c r="A1" t="inlineStr"><is><t>Cash</t></is></c></row><row r="2"><c r="A2"><f t="shared" si="0"/><v>12.5</v></c></row>';
    expect(await readXlsxGrid(zip([workbook, rels, ['xl/worksheets/sheet2.xml', sheet(rows)]]))).toEqual([['Cash'], ['12.5']]);
  });

  it('takes the first tab of the workbook, not the first part of the ZIP', async () => {
    const bytes = zip([['xl/worksheets/sheet1.xml', cash(1)], ['xl/worksheets/sheet2.xml', cash(2)], rels, workbook]);
    expect(await readXlsxGrid(bytes)).toEqual([['Cash'], ['2']]);
  });

  it('reads a date cell when the styles come after the sheet', async () => {
    const rows = '<row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"><c r="A2" s="1"><v>46327</v></c></row>';
    const styles = `<styleSheet xmlns="${MAIN}"><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>`;
    const strings = `<sst xmlns="${MAIN}"><si><t>Date</t></si></sst>`;
    const bytes = zip([workbook, rels, ['xl/sharedStrings.xml', strings], ['xl/worksheets/sheet2.xml', sheet(rows)], ['xl/styles.xml', styles]]);
    expect(await readXlsxGrid(bytes)).toEqual([['Date'], ['2026-11-01']]);
  });

  it('stops at maxRows', async () => {
    const bytes = await book([['Cash'], [1], [2], [3], [4]]);
    await expect(readXlsxGrid(bytes, { maxRows: 3 })).rejects.toThrow('At most 3 rows per import');
    expect(await readXlsxGrid(bytes, { maxRows: 4 })).toHaveLength(5);
  });

  it('rejects too many columns', async () => {
    await expect(readXlsxGrid(await book([Array.from({ length: 101 }, (_, i) => `c${i}`)]))).rejects.toThrow('At most 100 columns per import');
    const far: unknown[] = ['Cash'];
    far[149] = 'x';
    await expect(readXlsxGrid(await book([far]))).rejects.toThrow('At most 100 columns per import');
  });

  it('limits the unpacked size, also when the file lies about it', async () => {
    await expect(readXlsxGrid(await book([['Cash'], [1]]), { maxUncompressedBytes: 10 })).rejects.toThrow(/too large when unpacked/);
    const lying = zip([workbook, rels, ['xl/worksheets/sheet2.xml', cash(1) + ' '.repeat(100_000)]], 1);
    await expect(readXlsxGrid(lying, { maxUncompressedBytes: 50_000 })).rejects.toThrow(/too large when unpacked/);
  });

  it('rejects unreadable files, a damaged sheet and a workbook or document without a worksheet', async () => {
    const good = await book([['Cash'], [1]]);
    await expect(readXlsxGrid(good.subarray(0, 200))).rejects.toThrow('The Excel file could not be read');
    await expect(readXlsxGrid(Buffer.from('PK\u0003\u0004 not a zip'))).rejects.toThrow('The Excel file could not be read');
    const damaged = zip([['xl/worksheets/sheet2.xml', cash(1)], workbook, rels]);
    damaged.fill(0xff, 60, 90);
    await expect(readXlsxGrid(damaged)).rejects.toThrow('The Excel file could not be read');
    await expect(readXlsxGrid(await book())).rejects.toThrow('The workbook has no worksheet');
    // The first tab's part is missing: never read the second tab in its place.
    await expect(readXlsxGrid(zip([workbook, rels, ['xl/worksheets/sheet1.xml', cash(1)]]))).rejects.toThrow('The Excel file could not be read');
    const docx = zip([['[Content_Types].xml', '<Types/>'], ['word/document.xml', '<document/>']]);
    await expect(readXlsxGrid(docx)).rejects.toThrow('The workbook has no worksheet');
  });
});

describe('parseIbasUpload', () => {
  it('gives the same rows and hashes for the CSV and XLSX of the same text, across chunk boundaries', async () => {
    const names = Array.from({ length: 20_000 }, (_, i) => `Peña Nuñez ${i}`);
    const xlsx = await book([['AcctNo', 'Receipt No', 'Cash', 'Subscriber Name'], ...names.map((n, i) => [`${i}`, `OR-${i}`, '1,500.50', n])]);
    const csv = `AcctNo,Receipt No,Cash,Subscriber Name\n${names.map((n, i) => `${i},OR-${i},"1,500.50",${n}`).join('\n')}\n`;
    const fromXlsx = await parseIbasUpload(xlsx, XLSX);
    expect(fromXlsx).toEqual(parseIbasCsv(csv));
    expect(await parseIbasUpload(Buffer.from(csv), 'text/csv')).toEqual(fromXlsx);
  }, 30_000);
});
