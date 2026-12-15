import { GUIDELINE_FILES, GUIDELINES_DIR } from '../shared/guidelines.js';
import { loadVerifiConfig } from '../verifi.config.js';

/**
 * The old app's env names (Appendix A11, A12), read from the VERIFI_* settings through verifi.config.ts. Read on each
 * use: the API validated them at startup, and tests can change them.
 */
export const env = {
  get AI_ENABLED() {
    return loadVerifiConfig().aiEnabled;
  },
  get ANTHROPIC_API_KEY() {
    return loadVerifiConfig().anthropicApiKey;
  },
  get ANTHROPIC_MODEL() {
    return loadVerifiConfig().anthropicModel;
  },
};

export const referencesRoot = GUIDELINES_DIR;
export const guidelineFiles = GUIDELINE_FILES;
