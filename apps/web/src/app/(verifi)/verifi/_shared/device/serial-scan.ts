// Serial scan (guide 9.4, owner 2026-12-16): the browser's own BarcodeDetector where it exists (Chrome on Android),
// else the zxing-wasm ponyfill (iPhones, desktops). The WASM is served by Nexus, loaded only when a scanner opens, and
// precached by the offline worker; it never comes from a CDN.

/** Where Nexus serves the ZXing reader; the offline worker precaches the same path. */
export const ZXING_WASM_PATH = "/verifi/zxing/zxing_reader.wasm";

// Modem and bundle box labels: linear codes mostly, sometimes QR or Data Matrix.
const FORMATS = ["code_128", "code_39", "code_93", "codabar", "ean_13", "ean_8", "upc_a", "itf", "qr_code", "data_matrix"] as const;

/** A serial as VeriFi compares it, scanned or typed: uppercase letters and digits only (guide 9.5). */
export const normaliseSerial = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");

export interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

interface NativeDetectorClass {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
}

/** A barcode reader for live frames. Loads the WASM fallback only when the browser has no reader of its own. */
export async function createDetector(): Promise<Detector> {
  const native = (globalThis as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
  const supported = native ? await native.getSupportedFormats().catch(() => []) : [];
  const formats = FORMATS.filter((f) => supported.includes(f));
  if (native && formats.length) return new native({ formats });
  const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
  prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? ZXING_WASM_PATH : prefix + path) } });
  return new BarcodeDetector({ formats: [...FORMATS] });
}
