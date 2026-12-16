import { readdirSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { GUIDELINE_FILES, GUIDELINES_DIR } from '../shared/guidelines.js';

const API_ROOT = resolve(import.meta.dirname, '../../..');

describe('guideline images', () => {
  it('resolve to apps/api/resources/verifi/guidelines, with all 14 images', () => {
    expect(relative(API_ROOT, GUIDELINES_DIR).replaceAll('\\', '/')).toBe('resources/verifi/guidelines');
    expect(readdirSync(GUIDELINES_DIR).filter((f) => f.endsWith('.png')).sort()).toEqual(Object.values(GUIDELINE_FILES).sort());
  });

  // src/verifi/photos and dist/verifi/photos are both three levels below the API root, which is /app in the image.
  it('ship in the API Docker image next to dist/', () => {
    const dockerfile = readFileSync(resolve(API_ROOT, 'Dockerfile'), 'utf8');
    expect(dockerfile).toMatch(/^COPY --from=build \/repo\/apps\/api\/dist \.\/dist$/m);
    expect(dockerfile).toMatch(/^COPY --from=build \/repo\/apps\/api\/resources \.\/resources$/m);
  });
});
