import { BadRequestException } from '@nestjs/common';
import { PNG } from 'pngjs';

export const SAR_SIGNATURE_PREFIX = 'data:image/png;base64,';
const MAX_BYTES = 256 * 1024;
export const SAR_SIGNATURE_MAX_LENGTH =
  SAR_SIGNATURE_PREFIX.length + Math.ceil(MAX_BYTES / 3) * 4;
const PNG_HEADER = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

export function decodeSarSignature(input: string): Buffer {
  const invalid = () =>
    new BadRequestException(
      'Draw a visible PNG signature in each signature box.',
    );
  if (
    input.length > SAR_SIGNATURE_MAX_LENGTH ||
    !input.startsWith(SAR_SIGNATURE_PREFIX)
  )
    throw invalid();
  const encoded = input.slice(SAR_SIGNATURE_PREFIX.length);
  if (encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
    throw invalid();
  const buffer = Buffer.from(encoded, 'base64');
  if (
    buffer.length < 33 ||
    buffer.length > MAX_BYTES ||
    !buffer.subarray(0, 16).equals(PNG_HEADER)
  )
    throw invalid();
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (
    width < 20 ||
    height < 20 ||
    width > 2048 ||
    height > 2048 ||
    width * height > 1_000_000 ||
    buffer[24] !== 8 ||
    buffer[28] !== 0
  )
    throw invalid();

  if (!hasSinglePngHeader(buffer)) throw invalid();
  let image: PNG;
  try {
    image = PNG.sync.read(buffer);
  } catch {
    throw invalid();
  }
  let inkPixels = 0;
  for (let offset = 0; offset < image.data.length; offset += 4) {
    const alpha = image.data[offset + 3];
    const darkest = Math.min(
      image.data[offset],
      image.data[offset + 1],
      image.data[offset + 2],
    );
    if ((255 - darkest) * alpha > 55 * 255) inkPixels++;
  }
  if (inkPixels < 12) throw invalid();
  return PNG.sync.write(image);
}

/** The decoder takes its dimensions from IHDR. Require exactly the header we checked. */
function hasSinglePngHeader(buffer: Buffer): boolean {
  for (let offset = 33; offset + 12 <= buffer.length;) {
    const length = buffer.readUInt32BE(offset);
    const next = offset + 12 + length;
    if (next > buffer.length) return false;
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    if (type === 'IHDR') return false;
    if (type === 'IEND') return length === 0 && next === buffer.length;
    offset = next;
  }
  return false;
}
