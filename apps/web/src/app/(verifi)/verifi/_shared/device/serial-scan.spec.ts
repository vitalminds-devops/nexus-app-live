import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ZXING_WASM_SHA256 } from "barcode-detector/ponyfill";
import { describe, expect, it } from "vitest";
import { normaliseSerial, ZXING_WASM_PATH } from "./serial-scan";

describe("serial scan", () => {
  it("normalises a scanned or typed serial the same way: uppercase letters and digits only", () => {
    expect(normaliseSerial(" hwtc-5a3c 1002\n")).toBe("HWTC5A3C1002");
    expect(normaliseSerial("bb/00.42")).toBe("BB0042");
  });

  it("serves the exact WASM the installed barcode library expects (update it with the library)", () => {
    const file = readFileSync(path.join(import.meta.dirname, "../../../../../../public", ZXING_WASM_PATH));
    expect(createHash("sha256").update(file).digest("hex")).toBe(ZXING_WASM_SHA256);
  });
});
