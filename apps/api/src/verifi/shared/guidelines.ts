import { resolve } from 'node:path';

/** The guideline reference images: apps/api/resources in src, dist and the Docker image (private, never under web public/). */
export const GUIDELINES_DIR = resolve(import.meta.dirname, '../../../resources/verifi/guidelines');

/** Guideline image numbers used by `requirements[].references` (guide § 0.1). */
export const GUIDELINE_FILES: Record<number, string> = {
  2: '02-modem-serial-number.png',
  3: '03-speed-test.png',
  4: '04-nap-stencil.png',
  5: '05-inside-nap-before-patching.png',
  6: '06-inside-nap-after-patching.png',
  7: '07-power-meter-at-nap.png',
  8: '08-power-meter-at-niu.png',
  9: '09-actual-modem-location.png',
  10: '10-speed-test-with-subscriber.png',
  11: '11-house-bracket-location.png',
  12: '12-nap-pole.png',
  13: '13-last-pole.png',
  14: '14-midspan-to-house.png',
  15: '15-supporting-documents.png',
};
