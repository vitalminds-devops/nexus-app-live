import { sniff } from './sniff.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const zip = (entry: string) => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(26), Buffer.from(entry)]);
const OLE2 = Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(8)]);

describe('sniff', () => {
  it('trusts the bytes for images and PDF, whatever the name', () => {
    expect(sniff(PNG, 'report.xlsx')).toBe('image/png');
  });

  it('takes the office type from the extension only inside a matching container', () => {
    expect(sniff(zip('[Content_Types].xml'), 'stock.xlsx')).toMatch(/spreadsheetml/);
    expect(sniff(zip('[Content_Types].xml'), 'letter.docx')).toMatch(/wordprocessingml/);
    expect(sniff(zip('payload.exe'), 'stock.xlsx')).toBeUndefined();
    expect(sniff(zip('[Content_Types].xml'), 'stock.zip')).toBeUndefined();
    expect(sniff(OLE2, 'old.xls')).toBe('application/vnd.ms-excel');
    expect(sniff(OLE2, 'old.doc')).toBeUndefined();
  });

  it('accepts CSV only as UTF-8 text with no NUL bytes', () => {
    expect(sniff(Buffer.from('code,qty\nFC-1,5\n'), 'lines.csv')).toBe('text/csv');
    expect(sniff(Buffer.from([0x61, 0x00, 0x62]), 'lines.csv')).toBeUndefined();
    expect(sniff(Buffer.from([0xff, 0xfe, 0x41]), 'lines.csv')).toBeUndefined();
    expect(sniff(Buffer.from('<html>'), 'page.html')).toBeUndefined();
  });
});
