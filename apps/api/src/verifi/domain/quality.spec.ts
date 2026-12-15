import { FRAME_MARKER, greyQuality } from '@nexus/verifi-shared';
import sharp from 'sharp';
import { frameOnly, imageQuality, markedFrameHeight } from './quality.js';
import { allowedMetres, jobSite, metresBetween } from './site.js';

/** A JPEG with the capture screen's comment segment (FF FE) inserted after the SOI marker. */
function withComment(jpeg: Buffer, text: string) {
  const body = Buffer.from(text, 'latin1');
  const segment = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from([(body.length + 2) >> 8, (body.length + 2) & 0xff]), body]);
  return Buffer.concat([jpeg.subarray(0, 2), segment, jpeg.subarray(2)]);
}

// Sharp, bright, detailed top (noise) over a flat black stamp area.
async function stamped(width = 600, frame = 400, total = 480) {
  const top = await sharp(Buffer.from(Array.from({ length: width * frame * 3 }, (_, i) => ((i * 7919) % 251) as number)), { raw: { width, height: frame, channels: 3 } }).png().toBuffer();
  const jpeg = await sharp({ create: { width, height: total, channels: 3, background: '#000' } }).composite([{ input: top, top: 0, left: 0 }]).jpeg({ quality: 95 }).toBuffer();
  return withComment(jpeg, `${FRAME_MARKER}${frame}`);
}

describe('quality (Appendix A4)', () => {
  it('reads the stamp marker from the JPEG comment', async () => {
    expect(markedFrameHeight(await stamped())).toBe(400);
    expect(markedFrameHeight(await sharp({ create: { width: 10, height: 10, channels: 3, background: '#fff' } }).jpeg().toBuffer())).toBeUndefined();
    expect(markedFrameHeight(Buffer.from('not a jpeg'))).toBeUndefined();
  });

  it('judges blur and darkness only above the stamp', async () => {
    const photo = await stamped();
    const frame = await frameOnly(photo);
    expect((await sharp(frame).metadata()).height).toBe(400);
    const above = await sharp(frame).stats();
    expect(above.channels.slice(0, 3).every((c) => c.mean > 25)).toBe(true);
    // The full photo includes the black stamp area, so it is darker than the frame alone.
    const full = await sharp(photo).stats();
    expect(full.channels[0].mean).toBeLessThan(above.channels[0].mean);
  });

  it('measures sharpness with the shared greyQuality (server and phone agree)', async () => {
    const flat = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#808080' } }).jpeg().toBuffer();
    expect((await imageQuality(flat)).sharpnessVariance).toBeLessThan(1);
    expect(greyQuality([0, 0, 0, 0, 255, 0, 0, 0, 0], 3, 3).sharpnessVariance).toBe(0);
    expect((await imageQuality(await stamped())).sharpnessVariance).toBeGreaterThan(12);
  });
});

describe('site (Appendix A5)', () => {
  it('measures great-circle distance (haversine)', () => {
    expect(metresBetween({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111_195, -1);
    expect(metresBetween({ lat: 13.41, lng: 121.18 }, { lat: 13.41, lng: 121.18 })).toBe(0);
  });

  it('caps the phone accuracy at the radius', () => {
    expect(allowedMetres(200, 50)).toBe(250);
    expect(allowedMetres(200, 900)).toBe(400);
    expect(allowedMetres(200, null)).toBe(200);
    expect(allowedMetres(200, -5)).toBe(200);
  });

  it('skips 0,0, missing and invalid coordinates (Nexus job orders have none: decision 0013 § 2)', () => {
    expect(jobSite(null)).toBeUndefined();
    expect(jobSite({ latitude: 0, longitude: 0 })).toBeUndefined();
    expect(jobSite({ latitude: null, longitude: 121 })).toBeUndefined();
    expect(jobSite({ latitude: '', longitude: 121 })).toBeUndefined();
    expect(jobSite({ latitude: 91, longitude: 121 })).toBeUndefined();
    expect(jobSite({ latitude: '13.41', longitude: '121.18' })).toEqual({ lat: 13.41, lng: 121.18 });
  });
});
