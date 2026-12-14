import sharp from 'sharp';
import { inspectPhoto } from './photo-image.js';

const image = (width: number, height: number, format: 'jpeg' | 'png' | 'webp' = 'jpeg') =>
  sharp({ create: { width, height, channels: 3, background: '#7a8a9a' } })[format]().toBuffer();

describe('inspectPhoto', () => {
  it('accepts JPEG, PNG and WebP matching their declared type, and makes a 640 px WebP thumbnail without metadata', async () => {
    for (const format of ['jpeg', 'png', 'webp'] as const) {
      const result = await inspectPhoto(await image(1600, 1200, format), `image/${format}`);
      expect(result).toMatchObject({ width: 1600, height: 1200 });
      const thumb = await sharp(result.thumbnail).metadata();
      expect([thumb.format, thumb.width, thumb.height, thumb.exif]).toEqual(['webp', 640, 480, undefined]);
    }
  });

  it('refuses a type that differs from the declared one, a non-image and damaged bytes', async () => {
    const jpeg = await image(800, 600);
    await expect(inspectPhoto(jpeg, 'image/png')).rejects.toThrow('Choose a JPG, PNG or WebP image.');
    await expect(inspectPhoto(Buffer.from('%PDF-1.7 not a photo'), 'image/jpeg')).rejects.toThrow('Choose a JPG, PNG or WebP image.');
    await expect(inspectPhoto(jpeg.subarray(0, jpeg.length / 2), 'image/jpeg')).rejects.toThrow('Choose a JPG, PNG or WebP image.');
  });

  it('needs at least 320×240 in either orientation, and keeps small photos unenlarged', async () => {
    await expect(inspectPhoto(await image(319, 240), 'image/jpeg')).rejects.toThrow('The photo must be at least 320×240 pixels.');
    await expect(inspectPhoto(await image(320, 239), 'image/jpeg')).rejects.toThrow('at least 320×240');
    const portrait = await inspectPhoto(await image(240, 320), 'image/jpeg');
    expect(await sharp(portrait.thumbnail).metadata()).toMatchObject({ width: 240, height: 320 });
  });

  it('reports the upright size of a photo the camera stored rotated (EXIF orientation 6)', async () => {
    const rotated = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#000' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const result = await inspectPhoto(rotated, 'image/jpeg');
    expect(result).toMatchObject({ width: 600, height: 800 });
    const thumb = await sharp(result.thumbnail).metadata();
    expect([thumb.width, thumb.height, thumb.orientation]).toEqual([480, 640, undefined]);
  });
});
