import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import { crc32, createInflateRaw } from 'node:zlib';
import { XLSX } from '../files/sniff.js';
import { Prisma } from '../generated/prisma/client.js';
import { IbasCsvError, MAX_IBAS_ROWS, parseIbasCsv, parseIbasGrid, type IbasRow } from './ibas-csv.js';

export const MAX_XLSX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;
export const MAX_IBAS_COLUMNS = 100;

const UNREADABLE = 'The Excel file could not be read';

/** The text a CSV export would hold for the cell. */
export function normalizeCell(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  // 15 digits is what Excel keeps; it also removes float noise (19.990000000000002).
  if (typeof value === 'number') return Number.isFinite(value) ? new Prisma.Decimal(value.toPrecision(15)).toFixed() : '';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value instanceof Date) {
    // Excel stores a time as a day fraction, so whole seconds can come back a millisecond short.
    const [day, time] = new Date(Math.round(value.getTime() / 1000) * 1000).toISOString().slice(0, 19).split('T');
    return time === '00:00:00' ? day : `${day} ${time}`;
  }
  if ('richText' in value) return value.richText.map((run) => run.text).join('');
  if ('error' in value) return value.error;
  if ('hyperlink' in value) return value.text;
  // shortcut: a formula that yields a date keeps its Excel serial number; convert it if an IBAS export ever has formulas.
  return normalizeCell(value.result);
}

interface ZipEntry { method: number; crc: number; size: number; data: Buffer }

/** The parts of a ZIP by path, from its central directory. Encrypted and ZIP64 files (never needed below 4 GB) are refused. */
function unzip(bytes: Buffer): Map<string, ZipEntry> {
  const end = bytes.lastIndexOf('PK\x05\x06', undefined, 'latin1');
  if (end < 0) throw new IbasCsvError(UNREADABLE);
  const entries = new Map<string, ZipEntry>();
  let at = bytes.readUInt32LE(end + 16);
  for (let n = bytes.readUInt16LE(end + 10); n > 0; n--) {
    if (bytes.readUInt32LE(at) !== 0x02014b50 || bytes.readUInt16LE(at + 8) & 1) throw new IbasCsvError(UNREADABLE);
    const compressed = bytes.readUInt32LE(at + 20);
    const nameEnd = at + 46 + bytes.readUInt16LE(at + 28);
    const local = bytes.readUInt32LE(at + 42);
    if (bytes.readUInt32LE(local) !== 0x04034b50) throw new IbasCsvError(UNREADABLE);
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    if (start + compressed > bytes.length) throw new IbasCsvError(UNREADABLE);
    entries.set(bytes.toString('utf8', at + 46, nameEnd), {
      method: bytes.readUInt16LE(at + 10),
      crc: bytes.readUInt32LE(at + 16),
      size: bytes.readUInt32LE(at + 24),
      data: bytes.subarray(start, start + compressed),
    });
    at = nameEnd + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  return entries;
}

/**
 * shortcut: exceljs 4.4.0 internals, used as XML parsers only; recheck when exceljs is upgraded. Its public streaming
 * reader takes sheets in ZIP order, unpacks them to temp files it does not always delete, and splits multi-byte
 * characters between chunks.
 */
interface WorkbookParser {
  model?: { sheets?: { rId: string }[] };
  workbookRels?: { Id: string; Target: string }[];
  _parseRels(xml: Readable): Promise<void>;
  _parseWorkbook(xml: Readable): Promise<void>;
  _parseStyles(xml: Readable): Promise<void>;
  _parseSharedStrings(xml: Readable): AsyncIterable<unknown>;
  _parseWorksheet(xml: AsyncIterable<string>, sheetNo: string): Iterable<{ value: AsyncIterable<ExcelJS.Row> }>;
}

/** The first worksheet as text, header included and blank rows dropped, like parseCsv. Limits stop the reading, not only the result. */
export async function readXlsxGrid(
  bytes: Buffer,
  { maxRows = MAX_IBAS_ROWS, maxUncompressedBytes = MAX_XLSX_UNCOMPRESSED_BYTES } = {},
): Promise<string[][]> {
  let budget = maxUncompressedBytes;
  async function* xml({ method, crc, size, data }: ZipEntry) {
    const tooLarge = () => new IbasCsvError('Excel file is too large when unpacked');
    if (size > budget) throw tooLarge();
    if (method !== 0 && method !== 8) throw new IbasCsvError(UNREADABLE);
    const inflate = method === 8 ? createInflateRaw() : undefined;
    inflate?.end(data);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let seen = 0;
    for await (const chunk of (inflate ?? [data]) as AsyncIterable<Buffer>) {
      budget -= chunk.length; // the real size: the declared one can lie
      if (budget < 0) throw tooLarge();
      seen = crc32(chunk, seen);
      yield decoder.decode(chunk, { stream: true });
    }
    if (seen !== crc) throw new IbasCsvError(UNREADABLE);
  }

  try {
    const parts = unzip(bytes);
    const read = async (path: string, parse: (xml: Readable) => Promise<void>) => {
      const part = parts.get(path);
      if (part) await parse(Readable.from(xml(part)));
    };
    const book = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from([]), {
      worksheets: 'emit', sharedStrings: 'cache', styles: 'cache', hyperlinks: 'ignore',
    }) as unknown as WorkbookParser;
    await read('xl/_rels/workbook.xml.rels', (part) => book._parseRels(part));
    await read('xl/workbook.xml', (part) => book._parseWorkbook(part));
    const sheet = (book.model?.sheets ?? [])
      .map(({ rId }) => book.workbookRels?.find((rel) => rel.Id === rId)?.Target ?? '')
      .map((target) => (target.startsWith('/') ? target.slice(1) : `xl/${target}`))
      .find((path) => path.startsWith('xl/worksheets/')); // a chart sheet is not a worksheet
    if (!sheet) throw new IbasCsvError('The workbook has no worksheet');
    const sheetPart = parts.get(sheet);
    if (!sheetPart) throw new IbasCsvError(UNREADABLE);
    await read('xl/styles.xml', (part) => book._parseStyles(part));
    await read('xl/sharedStrings.xml', async (part) => {
      for await (const _ of book._parseSharedStrings(part));
    });

    const grid: string[][] = [];
    for (const { value: rows } of book._parseWorksheet(xml(sheetPart), '1')) {
      for await (const row of rows) {
        const cells: string[] = Array(grid[0]?.length ?? 0).fill('');
        row.eachCell((cell, column) => {
          // `cell.value` drops a formula result of 0.
          const text = normalizeCell(cell.formula ? ({ formula: cell.formula, result: cell.result } as ExcelJS.CellValue) : cell.value);
          if (!text) return;
          if (column > MAX_IBAS_COLUMNS) throw new IbasCsvError(`At most ${MAX_IBAS_COLUMNS} columns per import`);
          while (cells.length < column) cells.push('');
          cells[column - 1] = text;
        });
        if (!cells.some(Boolean)) continue;
        grid.push(cells);
        if (grid.length > maxRows + 1) throw new IbasCsvError(`At most ${maxRows} rows per import`);
      }
    }
    return grid;
  } catch (e) {
    // Reader errors describe library internals; the user only needs to know the file is bad.
    throw e instanceof IbasCsvError ? e : new IbasCsvError(UNREADABLE);
  }
}

export async function parseIbasUpload(bytes: Buffer, mimeType: string): Promise<IbasRow[]> {
  return mimeType === XLSX ? parseIbasGrid(await readXlsxGrid(bytes)) : parseIbasCsv(bytes.toString('utf8'));
}
