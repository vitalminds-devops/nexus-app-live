// Copied from docs/verifi/verifi-rebuild.md Appendix A4; only import paths changed.
import sharp from 'sharp';
import { FRAME_MARKER, greyQuality } from '@nexus/verifi-shared';
export async function imageQuality(buffer: Buffer) {
  const { data, info } = await sharp(buffer)
    .rotate()
    .resize({ width: 512, withoutEnlargement: true })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return greyQuality(data, info.width, info.height);
}

/** The row where the capture stamp starts, written by the capture screen; undefined if unmarked. */
export function markedFrameHeight(jpeg: Buffer) {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return undefined;
  // Header segments run until the image data starts (SOS); each is FF, a type and a 2-byte length.
  for (let i = 2; i + 4 <= jpeg.length && jpeg[i] === 0xff && jpeg[i + 1] !== 0xda;) {
    const length = jpeg.readUInt16BE(i + 2);
    if (jpeg[i + 1] === 0xfe) {
      const text = jpeg.toString('latin1', i + 4, i + 2 + length);
      if (text.startsWith(FRAME_MARKER)) {
        const height = Number(text.slice(FRAME_MARKER.length));
        return Number.isInteger(height) && height > 0 ? height : undefined;
      }
    }
    i += 2 + length;
  }
  return undefined;
}

/** Only the rows above a photo's stamp, so the stamp never skews the quality checks. */
export async function frameOnly(jpeg: Buffer) {
  const height = markedFrameHeight(jpeg);
  const { width, height: full } = await sharp(jpeg).metadata();
  if (!height || !width || !full || height >= full) return jpeg;
  return sharp(jpeg).extract({ left: 0, top: 0, width, height }).toBuffer();
}
