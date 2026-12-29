import ExcelJS from 'exceljs';
import { crc32, deflateRawSync } from 'node:zlib';
import { XLSX } from '../files/sniff.js';
import { parseIbasCsv } from './ibas-csv.js';
import { parseIbasUpload, readXlsxGrid } from './ibas-xlsx.js';

const book = async (...sheets: unknown[][][]) => {
  const b = new ExcelJS.Workbook();
  sheets.forEach((rows, i) => b.addWorksheet(`s${i + 1}`).addRows(rows));
  return Buffer.from(await b.xlsx.writeBuffer());
};

/** A ZIP with the parts in the given order, so tests control what Excel, ExcelJS and a hostile writer may do. */
function zip(parts: [name: string, body: string][], declaredSize?: number, method = 8) {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, body] of parts) {
    const raw = Buffer.from(body);
    const data = method ? deflateRawSync(raw) : raw;
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0);
    fields.writeUInt16LE(method, 4);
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

/** A workbook with one sheet; `extra` adds or replaces parts such as shared strings and styles. */
const single = (rows: string, ...extra: [string, string][]) => zip([workbook, rels, ['xl/worksheets/sheet2.xml', sheet(rows)], ...extra]);
const strings = (items: string): [string, string] => ['xl/sharedStrings.xml', `<sst xmlns="${MAIN}">${items}</sst>`];
const styles = (body: string): [string, string] => ['xl/styles.xml', `<styleSheet xmlns="${MAIN}">${body}</styleSheet>`];
const UNREADABLE = 'The Excel file could not be read';

describe('cell text', () => {
  const formats = styles(`<numFmts><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd hh:mm:ss"/><numFmt numFmtId="165" formatCode="&quot;day&quot; #,##0.00\\d"/></numFmts>
    <cellStyleXfs><xf numFmtId="14"/></cellStyleXfs>
    <cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/></cellXfs><dxfs><dxf><numFmt numFmtId="165" formatCode="yyyy"/></dxf></dxfs>`);
  it.each([
    ['a number', '<c r="A1"><v>1500.5</v></c>', '1500.5'],
    ['float noise', '<c r="A1"><v>0.30000000000000004</v></c>', '0.3'],
    ['an exponent', '<c r="A1"><v>1.5E+3</v></c>', '1500'],
    ['a huge number', '<c r="A1"><v>1e21</v></c>', '1000000000000000000000'],
    ['zero', '<c r="A1"><v>0</v></c>', '0'],
    ['a boolean', '<c r="A1" t="b"><v>1</v></c>', 'TRUE'],
    ['an error', '<c r="A1" t="e"><v>#N/A</v></c>', '#N/A'],
    ['a formula error', '<c r="A1" t="e"><f>NA()</f><v>#N/A</v></c>', '#N/A'],
    ['a formula number', '<c r="A1"><f>1+2</f><v>3</v></c>', '3'],
    ['a formula result of 0', '<c r="A1"><f>1-1</f><v>0</v></c>', '0'],
    ['a filled-down formula', '<c r="A1"><f t="shared" si="0"/><v>12.5</v></c>', '12.5'],
    ['formula text', '<c r="A1" t="str"><f>"a"</f><v>00123</v></c>', '00123'],
    ['a date', '<c r="A1" s="1"><v>46327</v></c>', '2026-11-01'],
    ['a time a millisecond short', '<c r="A1" s="2"><v>46327.35434027776</v></c>', '2026-11-01 08:30:15'],
    ['a formula date', '<c r="A1" s="1"><f>TODAY()</f><v>46327</v></c>', '2026-11-01'],
    ['an amount format with d in quotes and escapes', '<c r="A1" s="3"><v>46327</v></c>', '46327'],
    ['inline text', '<c r="A1" t="inlineStr"><is><t>Cruz</t></is></c>', 'Cruz'],
    ['inline rich text', '<c r="A1" t="inlineStr"><is><r><t>10</t></r><r><rPr><b/></rPr><t>0.50</t></r></is></c>', '100.50'],
    ['inline text with a reading aid', '<c r="A1" t="inlineStr"><is><t>Cruz</t><rPh sb="0" eb="4"><t>kurusu</t></rPh></is></c>', 'Cruz'],
    ['shared text', '<c r="A1" t="s"><v>0</v></c>', 'Peña & "Co" &lt;'],
    ['shared rich text', '<c r="A1" t="s"><v>1</v></c>', 'Juan Cruz'],
    ['shared text with a reading aid', '<c r="A1" t="s"><v>2</v></c>', 'Cruz'],
    ['an escaped letter in inline text', '<c r="A1" t="inlineStr"><is><t>_x0041_BC</t></is></c>', 'ABC'],
    ['an escape in lower case hex', '<c r="A1" t="inlineStr"><is><t>Pe_x00f1_a</t></is></c>', 'Peña'],
    ['an escaped tab', '<c r="A1" t="inlineStr"><is><t>a_x0009_b</t></is></c>', 'a\tb'],
    ['an escaped underscore that keeps the text after it literal', '<c r="A1" t="inlineStr"><is><t>_x005F_x0041_</t></is></c>', '_x0041_'],
    ['an escaped null, which stays as typed', '<c r="A1" t="inlineStr"><is><t>a_x0000_b</t></is></c>', 'a_x0000_b'],
    ['a surrogate pair', '<c r="A1" t="inlineStr"><is><t>_xD83D__xDE00_</t></is></c>', '\u{1F600}'],
    ['a surrogate pair after an escaped underscore', '<c r="A1" t="inlineStr"><is><t>_x005F__xD83D__xDE00_</t></is></c>', '_\u{1F600}'],
    ['an escaped underscore before text that looks like a pair', '<c r="A1" t="inlineStr"><is><t>_x005F_xD83D__xDE00_</t></is></c>', '_xD83D__xDE00_'],
    ['a lone high surrogate', '<c r="A1" t="inlineStr"><is><t>a_xD83D_b</t></is></c>', 'a_xD83D_b'],
    ['a lone low surrogate', '<c r="A1" t="inlineStr"><is><t>a_xDE00_b</t></is></c>', 'a_xDE00_b'],
    ['a high surrogate then a letter', '<c r="A1" t="inlineStr"><is><t>_xD83D__x0041_</t></is></c>', '_xD83D_A'],
    ['a letter then a lone low surrogate', '<c r="A1" t="inlineStr"><is><t>_x0041__xDE00_</t></is></c>', 'A_xDE00_'],
    ['an escape that is not four hex digits', '<c r="A1" t="inlineStr"><is><t>_x41_ _xZZZZ_ _x00411_</t></is></c>', '_x41_ _xZZZZ_ _x00411_'],
    ['an escape in shared text', '<c r="A1" t="s"><v>3</v></c>', 'Cruz\u{1F600}'],
    ['an escape in a number, which is not text', '<c r="A1"><v>12</v></c>', '12'],
    ['a cell without a reference', '<c t="inlineStr"><is><t>x</t></is></c>', 'x'],
  ])('reads %s', async (_name, cell, expected) => {
    const shared = strings('<si><t>Peña &amp; "Co" &amp;lt;</t></si><si><r><t>Juan </t></r><r><t>Cruz</t></r></si><si><t>Cruz</t><rPh sb="0" eb="4"><t>kurusu</t></rPh></si><si><t>Cruz_xD83D__xDE00_</t></si>');
    expect(await readXlsxGrid(single(`<row r="1">${cell}</row>`, formats, shared))).toEqual([[expected]]);
  });

  it('refuses text it would otherwise read wrong: a missing shared string and CDATA', async () => {
    await expect(readXlsxGrid(single('<row r="1"><c r="A1" t="s"><v>5</v></c></row>', strings('<si><t>x</t></si>')))).rejects.toThrow(UNREADABLE);
    await expect(readXlsxGrid(single('<row r="1"><c r="A1" t="str"><v>1<![CDATA[0]]></v></c></row>'))).rejects.toThrow(UNREADABLE);
  });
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

  it('takes the first tab of the workbook, not the first part of the ZIP', async () => {
    const bytes = zip([['xl/worksheets/sheet1.xml', cash(1)], ['xl/worksheets/sheet2.xml', cash(2)], rels, workbook]);
    expect(await readXlsxGrid(bytes)).toEqual([['Cash'], ['2']]);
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
    // The first tab names no part at all: the same.
    await expect(readXlsxGrid(zip([[workbook[0], workbook[1].replace('rId2', 'rId9')], rels, ['xl/worksheets/sheet1.xml', cash(1)]]))).rejects.toThrow(UNREADABLE);
    await expect(readXlsxGrid(zip([workbook, rels, ['xl/worksheets/sheet2.xml', cash(1).replace('</sheetData></worksheet>', '')]]))).rejects.toThrow(UNREADABLE);
    const docx = zip([['[Content_Types].xml', '<Types/>'], ['word/document.xml', '<document/>']]);
    await expect(readXlsxGrid(docx)).rejects.toThrow('The workbook has no worksheet');
  });
});

// Each file is a few KB to a few hundred KB, just past one limit; far past it, the unlimited reader ran out of memory.
describe('small uploads that expand', () => {
  const A1 = '<row r="1"><c r="A1" t="inlineStr"><is><t>Cash</t></is></c></row>';
  /** `count` rows whose only cell is shared string 0. */
  const reuse = (count: number) => Array.from({ length: count }, (_, i) => `<row r="${i + 2}"><c r="A${i + 2}" t="s"><v>0</v></c></row>`).join('');

  it.each<[string, () => Buffer, string]>([
    ['shared strings by count', () => single(A1, strings('<si><r/></si>'.repeat(1_000_001))), 'At most 1000000 shared texts in an Excel file'],
    ['shared strings by size', () => single(A1, strings(`<si><t>${'x'.repeat(10_000)}</t></si>`.repeat(5_300))), 'Excel file is too large when unpacked'],
    ['styles by size', () => single(A1, styles(`<cellXfs>${'<xf/>'.repeat(2_200_000)}</cellXfs>`)), 'Excel file is too large when unpacked'],
    ['workbook relationships by size', () => zip([['xl/_rels/workbook.xml.rels', `<Relationships>${'<Relationship/>'.repeat(750_000)}</Relationships>`], workbook]), 'Excel file is too large when unpacked'],
    ['nested elements', () => single(A1 + '<a>'.repeat(100) + '</a>'.repeat(100)), UNREADABLE],
    ['one element with endless attributes', () => single(`${A1}<row ${Array.from({ length: 150_000 }, (_, i) => `a${i}=""`).join(' ')}/>`), UNREADABLE],
    ['cells in one row', () => single(`<row r="1">${Array.from({ length: 101 }, () => '<c t="b"><v>1</v></c>').join('')}</row>`), 'At most 100 columns per import'],
    ['a cell longer than Excel allows', () => single(A1 + reuse(1), strings(`<si><t>${'x'.repeat(32_768)}</t></si>`)), 'At most 32767 characters per cell'],
    ['inline text longer than Excel allows', () => single(`<row r="1"><c r="A1" t="inlineStr"><is>${`<r><t>${'x'.repeat(20_000)}</t></r>`.repeat(2)}</is></c></row>`), 'At most 32767 characters per cell'],
    ['one long shared string used by many cells', () => single(A1 + reuse(641), strings(`<si><t>${'x'.repeat(32_767)}</t></si>`)), 'At most 20971520 characters of text per import'],
  ])('refuses %s', async (_name, make, message) => {
    const bytes = make();
    expect(bytes.length).toBeLessThan(1024 * 1024);
    await expect(readXlsxGrid(bytes)).rejects.toThrow(message);
  }, 30_000);

  it.each<[string, string, number]>([
    ['one long unclosed number format', '['.repeat(100_000), 1],
    ['a long number format used by many styles', '0'.repeat(20_000), 200_000],
  ])('is not held up by %s', async (_name, code, uses) => {
    const bytes = single(A1, styles(`<numFmts><numFmt numFmtId="164" formatCode="${code}"/></numFmts><cellXfs>${'<xf numFmtId="164"/>'.repeat(uses)}</cellXfs>`));
    const start = performance.now();
    expect(await readXlsxGrid(bytes)).toEqual([['Cash']]);
    expect(performance.now() - start).toBeLessThan(2_000);
  }, 60_000);

  it('lets other requests run while it reads a part stored without compression', async () => {
    const bytes = zip([workbook, rels, ['xl/worksheets/sheet2.xml', sheet(A1 + '<row/>'.repeat(300_000))]], undefined, 0);
    let turns = 0;
    const timer = setInterval(() => turns++, 1);
    await readXlsxGrid(bytes);
    clearInterval(timer);
    expect(turns).toBeGreaterThan(10);
  }, 30_000);

  it('reads text up to the limits, and a part stored without compression', async () => {
    const text = 'x'.repeat(32_767);
    const grid = await readXlsxGrid(single(A1 + reuse(600), strings(`<si><t>${text}</t></si>`)));
    expect([grid.length, grid[600][0]]).toEqual([601, text]);
    expect(await readXlsxGrid(zip([workbook, rels, ['xl/worksheets/sheet2.xml', cash(7)]], undefined, 0))).toEqual([['Cash'], ['7']]);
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

describe('row hash', () => {
  it.each([
    ['trailing zeros', '100.50', 100.5],
    ['a whole amount written with decimals', '100.00', 100],
    ['thousands separators', '"1,234.50"', 1234.5],
  ])('is the same for the CSV and the XLSX when the amount has %s', async (_name, csvAmount, cellAmount) => {
    const csv = parseIbasCsv(`AcctNo,Receipt No,Cash\n123,OR-1,${csvAmount}\n`);
    const xlsx = await parseIbasUpload(await book([['AcctNo', 'Receipt No', 'Cash'], ['123', 'OR-1', cellAmount]]), XLSX);
    expect(xlsx[0].rowHash).toBe(csv[0].rowHash);
  });
  it('does not merge rows that differ only by a dotted reference in another column', () => {
    const hash = (note: string) => parseIbasCsv(`AcctNo,Cash,Note\n123,100,${note}\n`)[0].rowHash;
    expect(hash('Ref 12.10')).not.toBe(hash('Ref 12.1'));
    expect(hash('1.10')).not.toBe(hash('1.1'));
  });
  it('still tells apart different amounts and keeps leading zeros of an account number', async () => {
    const hash = (acct: string, cash: string) => parseIbasCsv(`AcctNo,Cash\n${acct},${cash}\n`)[0].rowHash;
    expect(hash('123', '100.5')).not.toBe(hash('123', '100.05'));
    expect(hash('00123', '100')).not.toBe(hash('123', '100'));
  });
});
