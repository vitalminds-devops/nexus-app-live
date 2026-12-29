import { createRequire } from 'node:module';
import { setImmediate } from 'node:timers/promises';
import { crc32, createInflateRaw } from 'node:zlib';
import { MAX_IBAS_UPLOAD_BYTES } from '../files/files.service.js';
import { XLSX } from '../files/sniff.js';
import { Prisma } from '../generated/prisma/client.js';
import { IbasCsvError, MAX_IBAS_COLUMNS, MAX_IBAS_ROWS, parseIbasCsv, parseIbasGrid, type IbasRow } from './ibas-csv.js';

type SaxEvent =
  | { eventType: 'opentag'; value: { name: string; attributes: Record<string, string> } }
  | { eventType: 'text'; value: string }
  | { eventType: 'closetag'; value: { name: string } };
/**
 * shortcut: the XML tokenizer inside exceljs 4.4.0, so no new dependency; recheck when exceljs is upgraded. The rest of
 * its reader is not used: it keeps every element in memory, loses parts of inline text and splits multi-byte characters.
 */
const parseSax = createRequire(import.meta.url)('exceljs/lib/utils/parse-sax.js') as (xml: AsyncIterable<string>) => AsyncIterable<SaxEvent[]>;

// A small ZIP can unpack to gigabytes, and a few bytes of XML can become a large object, so what is kept in memory has its own limits.
/** All parts together; the worksheet is streamed, so this bounds the time. */
export const MAX_XLSX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;
const MAX_SHARED_STRINGS_BYTES = 50 * 1024 * 1024;
const MAX_SHARED_STRINGS = 1_000_000;
/** Each of styles, workbook and relationships. */
const MAX_META_BYTES = 10 * 1024 * 1024;
/** The XML of one element or one text: the longest cell takes a third of it. */
const MAX_TOKEN_BYTES = 1024 * 1024;
const MAX_DEPTH = 64;
/** Excel's own limit. */
const MAX_CELL_CHARS = 32_767;
/** A shared string counts once for every cell that uses it. The same text as a CSV would exceed the upload limit too. */
const MAX_TEXT_CHARS = MAX_IBAS_UPLOAD_BYTES;

const UNREADABLE = 'The Excel file could not be read';
const TOO_LARGE = 'Excel file is too large when unpacked';

/**
 * OOXML writes a character it cannot put in XML as _xHHHH_ (a UTF-16 unit; _x005F_ is the escape of "_" itself).
 * One left-to-right pass, so text after an escaped underscore is never read again. A null and a surrogate that is not
 * part of a valid pair stay as typed: they are no character, and a lone surrogate would break the database's UTF-8.
 */
const X_ESCAPE = /_x([0-9A-Fa-f]{4})_(?:_x(D[C-Fc-f][0-9A-Fa-f]{2})_)?/g;
export const decodeXmlEscapes = (text: string) =>
  text.includes('_x')
    ? text.replace(X_ESCAPE, (all, unit: string, low?: string) => {
        const code = parseInt(unit, 16);
        if (code === 0 || (code >= 0xdc00 && code <= 0xdfff)) return all;
        if (code >= 0xd800 && code <= 0xdbff) return low ? String.fromCharCode(code, parseInt(low, 16)) : all;
        return String.fromCharCode(code) + (low ? `_x${low}_` : ''); // a lone low surrogate right after stays as typed
      })
    : text;

/** 15 digits is what Excel keeps; it also removes float noise (19.990000000000002). Never an exponent. */
const numberText = (n: number) => new Prisma.Decimal(n.toPrecision(15)).toFixed();

/** Excel counts days, so whole seconds can come back a millisecond short. */
function dateText(serial: number, date1904: boolean) {
  const seconds = Math.round((serial - 25_569 + (date1904 ? 1462 : 0)) * 86_400);
  const [day, time] = new Date(seconds * 1000).toISOString().slice(0, 19).split('T');
  return time === '00:00:00' ? day : `${day} ${time}`;
}

/** Date formats that Excel builds in, so the file has no code for them. */
const isBuiltInDate = (id: number) => (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58);

/** Looks at the code without its literals and [colours]. An unclosed one runs to the end, so the time stays linear. */
const isDateCode = (code: string) => code !== 'General' && /[ymdhs]/i.test(code.replace(/"[^"]*"?|\[[^\]]*]?|[\\_*]./g, ''));

/** A1 -> 1, AB7 -> 28. */
const columnOf = (ref: string) => Array.from(/^[A-Z]{0,3}/.exec(ref)![0]).reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0);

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

interface Handlers {
  /** `path` holds the open elements around this one, outermost first. */
  open?(name: string, attributes: Record<string, string>, path: string[]): void;
  text?(value: string, path: string[]): void;
  close?(name: string, path: string[]): void;
}

/** The first worksheet as text, header included and blank rows dropped, like parseCsv. Limits stop the reading, not only the result. */
export async function readXlsxGrid(
  bytes: Buffer,
  { maxRows = MAX_IBAS_ROWS, maxUncompressedBytes = MAX_XLSX_UNCOMPRESSED_BYTES } = {},
): Promise<string[][]> {
  let budget = maxUncompressedBytes;

  /** Reads one part, element by element. Names lose their namespace prefix. */
  async function read({ method, crc, size, data }: ZipEntry, maxBytes: number, handlers: Handlers) {
    if (method !== 0 && method !== 8) throw new IbasCsvError(UNREADABLE);
    if (size > Math.min(budget, maxBytes)) throw new IbasCsvError(TOO_LARGE);
    let left = maxBytes;
    let token = 0;
    async function* xml() {
      const decoder = new TextDecoder('utf-8', { fatal: true });
      let seen = 0;
      let tail = '';
      for await (const chunk of method === 8 ? createInflateRaw().end(data) : slices(data)) {
        const { length } = chunk as Buffer;
        budget -= length; // the real size: the declared one can lie
        left -= length;
        if (Math.min(budget, left) < 0) throw new IbasCsvError(TOO_LARGE);
        if ((token += length) > MAX_TOKEN_BYTES) throw new IbasCsvError(UNREADABLE);
        seen = crc32(chunk as Buffer, seen);
        const part = decoder.decode(chunk as Buffer, { stream: true });
        // The tokenizer drops CDATA, so its text would go missing. No spreadsheet program writes it.
        if ((tail + part).includes('<![CDATA[')) throw new IbasCsvError(UNREADABLE);
        tail = (tail + part).slice(-8);
        yield part;
      }
      if (seen !== crc) throw new IbasCsvError(UNREADABLE);
    }
    const path: string[] = [];
    for await (const events of parseSax(xml())) {
      if (events.length) token = 0;
      for (const { eventType, value } of events) {
        if (eventType === 'text') {
          handlers.text?.(value, path);
          continue;
        }
        const name = value.name.slice(value.name.indexOf(':') + 1);
        if (eventType === 'opentag') {
          handlers.open?.(name, value.attributes, path);
          if (path.push(name) > MAX_DEPTH) throw new IbasCsvError(UNREADABLE);
        } else {
          path.pop();
          handlers.close?.(name, path);
        }
      }
    }
    if (path.length) throw new IbasCsvError(UNREADABLE);
  }

  const append = (text: string, more: string) => {
    if (text.length + more.length > MAX_CELL_CHARS) throw new IbasCsvError(`At most ${MAX_CELL_CHARS} characters per cell`);
    return text + more;
  };

  try {
    const parts = unzip(bytes);
    const readIfPresent = async (path: string, maxBytes: number, handlers: Handlers) => {
      const part = parts.get(path);
      if (part) await read(part, maxBytes, handlers);
    };

    const rels = new Map<string, { type: string; path: string }>();
    await readIfPresent('xl/_rels/workbook.xml.rels', MAX_META_BYTES, {
      open(name, { Id, Type = '', Target = '' }) {
        if (name === 'Relationship') rels.set(Id, { type: Type.split('/').at(-1)!, path: Target.startsWith('/') ? Target.slice(1) : `xl/${Target}` });
      },
    });
    let sheet: string | undefined;
    let date1904 = false;
    await readIfPresent('xl/workbook.xml', MAX_META_BYTES, {
      open(name, attributes, path) {
        if (name === 'workbookPr') date1904 = ['1', 'true'].includes(attributes.date1904);
        if (name !== 'sheet' || path.at(-1) !== 'sheets' || sheet) return;
        const id = Object.entries(attributes).find(([key]) => key.endsWith(':id'))?.[1];
        const rel = id && rels.get(id);
        if (!rel) throw new IbasCsvError(UNREADABLE); // never read a later tab in its place
        if (rel.type === 'worksheet') sheet = rel.path; // a chart sheet is not a worksheet
      },
    });
    if (!sheet) throw new IbasCsvError('The workbook has no worksheet');
    const sheetPart = parts.get(sheet);
    if (!sheetPart) throw new IbasCsvError(UNREADABLE);

    const dateFormats = new Map<number, boolean>(); // decided once: many styles can share one long code
    const cellFormats: number[] = [];
    await readIfPresent('xl/styles.xml', MAX_META_BYTES, {
      open(name, { numFmtId, formatCode }, path) {
        if (name === 'numFmt' && path.at(-1) === 'numFmts') dateFormats.set(Number(numFmtId), isDateCode(formatCode ?? ''));
        if (name === 'xf' && path.at(-1) === 'cellXfs') cellFormats.push(Number(numFmtId ?? 0));
      },
    });
    const dates = cellFormats.map((id) => dateFormats.get(id) ?? isBuiltInDate(id));

    const shared: string[] = [];
    await readIfPresent('xl/sharedStrings.xml', MAX_SHARED_STRINGS_BYTES, {
      open(name) {
        if (name !== 'si') return;
        if (shared.length === MAX_SHARED_STRINGS) throw new IbasCsvError(`At most ${MAX_SHARED_STRINGS} shared texts in an Excel file`);
        shared.push('');
      },
      text(value, path) {
        if (path.at(-1) === 't' && !path.includes('rPh')) shared.push(append(shared.pop()!, value)); // rPh is a reading aid
      },
    });

    const cellText = (type: string | undefined, style: number, text: string) => {
      if (!text) return '';
      if (type === 's') {
        const found = shared[Number(text)];
        if (found === undefined) throw new IbasCsvError(UNREADABLE);
        return decodeXmlEscapes(found);
      }
      if (type === 'b') return Number(text) ? 'TRUE' : 'FALSE';
      const n = Number(text);
      if (type === 'inlineStr' || type === 'str') return decodeXmlEscapes(text);
      if ((type && type !== 'n') || !Number.isFinite(n)) return text;
      return dates[style] ? dateText(n, date1904) : numberText(n);
    };

    const grid: string[][] = [];
    let total = 0;
    let row: string[] = [];
    let column = 0;
    let cell = { type: undefined as string | undefined, style: 0, text: '' };
    await read(sheetPart, maxUncompressedBytes, {
      open(name, { r, t, s }, path) {
        if (path.at(-1) === 'sheetData' && name === 'row') {
          row = Array(grid[0]?.length ?? 0).fill('');
          column = 0;
        } else if (path.at(-1) === 'row' && name === 'c') {
          column = r ? columnOf(r) : column + 1;
          cell = { type: t, style: Number(s ?? 0), text: '' };
        }
      },
      text(value, path) {
        const parent = path.at(-1);
        if (path[2] === 'row' && (parent === 'v' || (parent === 't' && !path.includes('rPh')))) cell.text = append(cell.text, value);
      },
      close(name, path) {
        if (path.at(-1) === 'row' && name === 'c') {
          const text = cellText(cell.type, cell.style, cell.text);
          if (!text) return;
          if (column < 1) throw new IbasCsvError(UNREADABLE);
          if (column > MAX_IBAS_COLUMNS) throw new IbasCsvError(`At most ${MAX_IBAS_COLUMNS} columns per import`);
          if ((total += text.length) > MAX_TEXT_CHARS) throw new IbasCsvError(`At most ${MAX_TEXT_CHARS} characters of text per import`);
          while (row.length < column) row.push('');
          row[column - 1] = text;
        } else if (path.at(-1) === 'sheetData' && name === 'row' && row.some(Boolean)) {
          grid.push(row);
          if (grid.length > maxRows + 1) throw new IbasCsvError(`At most ${maxRows} rows per import`);
        }
      },
    });
    return grid;
  } catch (e) {
    // Reader errors describe library internals; the user only needs to know the file is bad.
    throw e instanceof IbasCsvError ? e : new IbasCsvError(UNREADABLE);
  }
}

/** An uncompressed part in small pieces, with other requests let in between them, as inflating does. */
async function* slices(data: Buffer) {
  for (let at = 0; at < data.length; at += 16_384) {
    await setImmediate();
    yield data.subarray(at, at + 16_384);
  }
}

export async function parseIbasUpload(bytes: Buffer, mimeType: string): Promise<IbasRow[]> {
  return mimeType === XLSX ? parseIbasGrid(await readXlsxGrid(bytes)) : parseIbasCsv(bytes.toString('utf8'));
}
