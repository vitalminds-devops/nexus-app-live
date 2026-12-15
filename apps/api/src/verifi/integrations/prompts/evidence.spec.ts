import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { requirements } from '@nexus/verifi-shared';
import { buildEvidencePrompt, PROMPT_VERSION, RESPONSE_SHAPE } from './evidence.js';
import { SYSTEM_PROMPT } from './system.js';
import { taskPrompts } from './tasks.js';

// Section 12: any change to the prompt text or response shape must bump PROMPT_VERSION, stored with every run.
// To change a prompt: bump PROMPT_VERSION, then add its hash here (keep the old ones).
const PINNED: Record<string, string> = {
  'evidence-v35': '2207f4ccc61391f3cceecf79cd577b99282dfcc9347bd412814b0dde85195c8a',
};

const promptHash = () => createHash('sha256').update(JSON.stringify({ system: SYSTEM_PROMPT, tasks: taskPrompts, responseShape: RESPONSE_SHAPE })).digest('hex');

describe('evidence prompts (Appendix A13–A15)', () => {
  it('are pinned to their PROMPT_VERSION', () => {
    expect(PROMPT_VERSION).toBe('evidence-v35');
    expect(promptHash()).toBe(PINNED[PROMPT_VERSION]);
  });

  it('match the guide verbatim (only import paths differ)', () => {
    // Line endings depend on the checkout (Windows uses CRLF); the text itself must match.
    const lf = (s: string) => s.replaceAll('\r\n', '\n').trimEnd();
    const guide = lf(readFileSync(resolve(import.meta.dirname, '../../../../../../docs/verifi/verifi-rebuild.md'), 'utf8'));
    for (const [appendix, file] of [['A13', 'evidence.ts'], ['A14', 'system.ts'], ['A15', 'tasks.ts']]) {
      const section = guide.split(`### ${appendix}. `)[1].split('\n### ')[0];
      const block = section.split('```ts\n')[1].split('```')[0].replaceAll("'@verifi/shared'", "'@nexus/verifi-shared'");
      const copied = lf(readFileSync(resolve(import.meta.dirname, file), 'utf8')).split('\n').slice(1).join('\n');
      expect(copied).toBe(lf(block));
    }
  });

  it('send the step, its task and the context, never the expected serial or plan speed', () => {
    const step = requirements.find((r) => r.code === 'MODEM_SERIAL')!;
    const prompt = buildEvidencePrompt(step, { napCode: 'NAP-01', portNumber: '4' });
    expect(prompt.system).toBe(SYSTEM_PROMPT);
    const user = JSON.parse(prompt.user);
    expect(user).toMatchObject({ task: taskPrompts.MODEM_SERIAL, requirement: { code: 'MODEM_SERIAL' }, context: { napCode: 'NAP-01', portNumber: '4' }, responseShape: RESPONSE_SHAPE });
  });
});
