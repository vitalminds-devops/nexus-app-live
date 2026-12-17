import { greyQuality } from "@nexus/verifi-shared";

// Appendix A19, copied; the pixel maths is split out as `pixelQuality` so it can be tested without a canvas.
// The server measures blur on the photo scaled to at most this width; the camera measures the same
// way so its live hint and burst choice agree with the server's check.
const WIDTH = 512;
// A pixel this bright has lost its detail to over-exposure or glare.
const CLIPPED_GREY = 250;
let canvas: HTMLCanvasElement | undefined;

/** A part of a camera frame or canvas, in its own pixels. */
export type Area = { x: number; y: number; width: number; height: number };

/**
 * Brightness (0–255), sharpness (Laplacian variance) and the share of washed-out pixels (0–1) of an
 * area of a frame.
 */
export function frameQuality(source: CanvasImageSource, area: Area) {
  const width = Math.max(1, Math.min(WIDTH, Math.round(area.width))),
    height = Math.max(1, Math.round((area.height * width) / area.width));
  canvas ??= document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(source, area.x, area.y, area.width, area.height, 0, 0, width, height);
  return pixelQuality(context.getImageData(0, 0, width, height).data, width, height);
}

/** The same measures from RGBA pixels already scaled to the server's width. */
export function pixelQuality(pixels: ArrayLike<number>, width: number, height: number) {
  // Luminance, as the server's greyscale conversion.
  const grey = new Uint8ClampedArray(width * height);
  let clipped = 0;
  for (let i = 0; i < grey.length; i++) {
    grey[i] = 0.2126 * pixels[i * 4] + 0.7152 * pixels[i * 4 + 1] + 0.0722 * pixels[i * 4 + 2];
    if (grey[i] >= CLIPPED_GREY) clipped++;
  }
  return { ...greyQuality(grey, width, height), clipped: clipped / grey.length };
}

/** Washed out: mostly bright with much of it blown to white, or nearly white all over. */
export const overexposed = (quality: { brightness: number; clipped: number }) =>
  (quality.brightness > 190 && quality.clipped > 0.25) || quality.brightness > 235;
