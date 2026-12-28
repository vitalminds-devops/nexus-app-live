import { detectContentType } from '@nestjs/storage';

export const IMAGE_OR_PDF = ['image/jpeg', 'image/png', 'application/pdf'];
/** Tenant logos: shown as images in the shell, so no PDF (and no SVG, which can carry script). */
export const LOGO_IMAGES = ['image/png', 'image/jpeg'];
export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLS = 'application/vnd.ms-excel';
const CSV = 'text/csv';
/** Delivery documents (Inventory API-INTEGRATIONS § 5): images, PDF and office/spreadsheet files. */
export const DOCUMENTS = [...IMAGE_OR_PDF, XLSX, DOCX, XLS, CSV];
/** IBAS audit-trail exports (CRM F14). */
export const CSV_OR_XLSX = [CSV, XLSX];

const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE2 = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/**
 * The file's type from its bytes. Office formats share containers (ZIP, OLE2) and CSV has no signature, so for
 * those the extension picks among types the bytes allow: a renamed HTML or EXE is still rejected.
 */
export function sniff(bytes: Buffer, fileName: string): string | undefined {
  const known = detectContentType(bytes);
  if (known) return known;
  const ext = fileName.toLowerCase().split('.').pop();
  if (bytes.subarray(0, 4).equals(ZIP) && bytes.includes('[Content_Types].xml')) {
    return ext === 'xlsx' ? XLSX : ext === 'docx' ? DOCX : undefined;
  }
  if (bytes.subarray(0, 8).equals(OLE2)) return ext === 'xls' ? XLS : undefined;
  if (ext === 'csv' && !bytes.includes(0) && isUtf8(bytes)) return CSV;
  return undefined;
}

function isUtf8(bytes: Buffer) {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}
