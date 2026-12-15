// Copied from docs/verifi/verifi-rebuild.md Appendix A13; only import paths changed.
import type { Requirement } from '@nexus/verifi-shared';
import { SYSTEM_PROMPT } from './system.js';
import { taskPrompts } from './tasks.js';
// Bump when the system prompt, task prompts or RESPONSE_SHAPE change (tests/unit/prompt.test.ts
// enforces it). The version is stored with each verification run.
export const PROMPT_VERSION = 'evidence-v35';
export const RESPONSE_SHAPE = {
  findings: [
    {
      key: 'required check key',
      result: 'PASS | FAIL | UNCERTAIN',
      explanation: 'Visible evidence and limitations',
    },
  ],
  extracted: {
    napCode: null,
    portNumber: null,
    serialNumber: null,
    downloadMbps: null,
    wavelength: null,
    powerDbm: null,
    connectionMethod: 'UNKNOWN',
  },
  summary: 'One or two plain sentences for the technician',
  suggestion: 'One retake action of at most 10 words, or empty if it meets the guideline',
} as const;
export function buildEvidencePrompt(requirement: Requirement, context: Record<string, unknown>) {
  return {
    system: SYSTEM_PROMPT,
    user: JSON.stringify({
      task: taskPrompts[requirement.code] ?? `Task: assess this photo for "${requirement.title}".`,
      requirement,
      context,
      responseShape: RESPONSE_SHAPE,
    }),
  };
}
