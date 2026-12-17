import { FRAME_MARKER, greyQuality, MIN_SHARPNESS } from "@nexus/verifi-shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fitText, stampBox, stampLines, stampMetrics, withFrameMarker } from "./capture-stamp";
import { noteServerTime, serverNow } from "./clock";
import { overexposed, pixelQuality } from "./frame-quality";

describe("server clock (A18)", () => {
  afterEach(() => vi.useRealTimers());

  it("applies the offset measured online to capture times taken later", () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T06:00:00Z") });
    // The server is 90 s ahead of this phone.
    noteServerTime("Tue, 15 Dec 2026 06:01:30 GMT");
    vi.setSystemTime(new Date("2026-12-15T07:00:00Z"));
    expect(serverNow().toISOString()).toBe("2026-12-15T07:01:30.000Z");
  });

  it("keeps the last offset when a response has no usable Date header", () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T06:00:00Z") });
    noteServerTime("Tue, 15 Dec 2026 05:59:00 GMT");
    noteServerTime(null);
    noteServerTime("not a date");
    expect(serverNow().toISOString()).toBe("2026-12-15T05:59:00.000Z");
  });
});

describe("frame quality (A19)", () => {
  const rgba = (width: number, height: number, grey: (x: number, y: number) => number) => {
    const out = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) out.set([grey(x, y), grey(x, y), grey(x, y), 255], (y * width + x) * 4);
    return out;
  };

  it("measures exactly as the server's greyQuality, with the same blur threshold", () => {
    const sharp = rgba(64, 48, (x, y) => ((x + y) % 2 ? 230 : 20));
    const flat = rgba(64, 48, () => 120);
    const grey = new Uint8ClampedArray(64 * 48).map((_, i) => (((i % 64) + Math.floor(i / 64)) % 2 ? 230 : 20));
    const quality = pixelQuality(sharp, 64, 48);
    expect({ brightness: quality.brightness, sharpnessVariance: quality.sharpnessVariance }).toEqual(greyQuality(grey, 64, 48));
    expect(quality.sharpnessVariance).toBeGreaterThan(MIN_SHARPNESS);
    expect(pixelQuality(flat, 64, 48).sharpnessVariance).toBeLessThan(MIN_SHARPNESS);
  });

  it("counts washed-out pixels and flags over-exposure", () => {
    const glare = pixelQuality(rgba(10, 10, (x) => (x < 4 ? 255 : 200)), 10, 10);
    expect(glare.clipped).toBe(0.4);
    expect(overexposed(glare)).toBe(true);
    expect(overexposed(pixelQuality(rgba(10, 10, () => 128), 10, 10))).toBe(false);
  });
});

describe("capture stamp (A20)", () => {
  it("writes the job order, technician, position and Manila time", () => {
    expect(
      stampLines({
        joNumber: "REP-20261215-0001",
        technician: "TEO RAMOS",
        location: { latitude: 13.411534, longitude: 121.180298, accuracy: 7.6 },
        capturedAt: new Date("2026-12-15T06:05:09Z"),
        place: "Calapan City",
      }),
    ).toEqual([
      "JO REP-20261215-0001 · Teo Ramos",
      "13.41153, 121.18030 ±8 m",
      "15 Dec 2026 14:05:09 (UTC+08:00)",
      "Calapan City",
    ]);
    expect(stampLines({ joNumber: "1", technician: "x", capturedAt: new Date(0) }).slice(1)).toEqual([
      "No GPS position",
      "01 Jan 1970 08:00:00 (UTC+08:00)",
      "Place name unavailable",
    ]);
  });

  it("sizes the box from the shorter side and keeps it in the bottom-right corner", () => {
    // 4000×3000: font 75, padding 45, strip round(75 × 6.6) = 495.
    expect(stampMetrics(4000, 3000)).toEqual({ font: 75, lineHeight: 75 * 1.35, padding: 45, strip: 495 });
    expect(stampMetrics(4000, 3000)).toEqual({ ...stampMetrics(3000, 4000) });
    expect(stampBox(4000, 3000, [1000, 1500])).toEqual({ x: 4000 - 45 - 1590, y: 3000 - 45 - 495, width: 1590, height: 495 });
    // Never wider than three quarters of the frame; never a font below 14 px.
    expect(stampBox(400, 300, [900]).width).toBe(300);
    expect(stampMetrics(200, 100).font).toBe(14);
  });

  it("shortens a line that doesn't fit with an ellipsis", () => {
    const measure = (s: string) => s.length * 10;
    expect(fitText("Calapan City", 200, measure)).toBe("Calapan City");
    expect(fitText("Calapan City", 80, measure)).toBe("Calapan…");
  });

  it("writes the stamp row into a JPEG comment right after the start-of-image marker", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 1, 2, 3]);
    const out = withFrameMarker(jpeg, 2505);
    const text = `${FRAME_MARKER}2505`;
    expect([...out.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xfe]);
    expect((out[4] << 8) | out[5]).toBe(text.length + 2);
    expect(new TextDecoder().decode(out.subarray(6, 6 + text.length))).toBe(text);
    expect([...out.subarray(6 + text.length)]).toEqual([0xff, 0xdb, 1, 2, 3]);
  });
});
