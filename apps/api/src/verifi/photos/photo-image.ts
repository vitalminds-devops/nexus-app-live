import sharp from 'sharp';
import { VerifiInvalid } from '../domain/errors.js';

const FORMATS: Record<string, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
// Section 6.3 step 6. failOn 'warning' rejects truncated or damaged files instead of decoding what it can.
const OPTIONS = { limitInputPixels: 40_000_000, failOn: 'warning' } as const;
const NOT_A_PHOTO = 'Choose a JPG, PNG or WebP image.';

/**
 * Checks the real image (format matching the declared MIME type, a single frame, at least 320×240 in either
 * orientation) and makes the 640 px WebP thumbnail: rotated upright, metadata stripped.
 */
export async function inspectPhoto(bytes: Buffer, declaredMime: string) {
  const meta = await sharp(bytes, OPTIONS)
    .metadata()
    .catch(() => {
      throw new VerifiInvalid(NOT_A_PHOTO);
    });
  if (!meta.format || FORMATS[meta.format] !== declaredMime || (meta.pages ?? 1) > 1) throw new VerifiInvalid(NOT_A_PHOTO);
  const width = meta.autoOrient?.width ?? meta.width ?? 0;
  const height = meta.autoOrient?.height ?? meta.height ?? 0;
  if (Math.max(width, height) < 320 || Math.min(width, height) < 240) throw new VerifiInvalid('The photo must be at least 320×240 pixels.');
  try {
    const thumbnail = await sharp(bytes, OPTIONS)
      .rotate()
      .resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    return { width, height, mimeType: declaredMime, thumbnail };
  } catch {
    throw new VerifiInvalid(NOT_A_PHOTO);
  }
}
