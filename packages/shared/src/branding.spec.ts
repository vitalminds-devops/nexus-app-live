import { describe, expect, it } from 'vitest';
import { contrastWithWhite, MIN_BRAND_CONTRAST } from './branding.js';

describe('contrastWithWhite', () => {
  it('matches the WCAG ratios', () => {
    expect(contrastWithWhite('#000000')).toBeCloseTo(21, 5);
    expect(contrastWithWhite('#FFFFFF')).toBeCloseTo(1, 5);
    // gray-900, the default --primary, passes; a light yellow does not.
    expect(contrastWithWhite('#111827')).toBeGreaterThan(MIN_BRAND_CONTRAST);
    expect(contrastWithWhite('#facc15')).toBeLessThan(MIN_BRAND_CONTRAST);
    // #767676 is the classic AA boundary grey.
    expect(contrastWithWhite('#767676')).toBeCloseTo(4.54, 2);
  });
});
