import { requirements } from '@nexus/verifi-shared';
import sharp from 'sharp';
import { withAiUsage } from './ai-usage.js';
import { ClaudeVision, visionJsonSchema } from './claude.js';

const step = (code: string) => requirements.find((r) => r.code === code)!;
const answer = {
  findings: [{ key: 'serialReadable', result: 'PASS', explanation: 'Readable' }],
  extracted: { napCode: null, portNumber: null, serialNumber: 'ZTEG1234', downloadMbps: null, wavelength: null, powerDbm: null, connectionMethod: 'UNKNOWN' },
  summary: 'The serial is readable.',
  suggestion: '',
};
type Create = ReturnType<typeof vi.fn>;

/** ClaudeVision with its SDK client replaced: no request leaves the test. */
function vision(reply: object) {
  const v = new ClaudeVision();
  const create: Create = vi.fn().mockResolvedValue({ stop_reason: 'end_turn', usage: { input_tokens: 1200, output_tokens: 300 }, content: [{ type: 'text', text: JSON.stringify(answer) }], ...reply });
  (v as unknown as { client: { messages: { create: Create } } }).client = { messages: { create } };
  return { v, create };
}

describe('ClaudeVision (Appendix A12)', () => {
  let photo: Buffer;
  beforeAll(async () => {
    photo = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#556677' } }).jpeg().toBuffer();
  });
  beforeEach(() => {
    vi.stubEnv('VERIFI_AI_ENABLED', 'true');
    vi.stubEnv('VERIFI_ANTHROPIC_API_KEY', 'test-key');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('parses the structured answer with visionResultSchema and sends the policy settings', async () => {
    const { v, create } = vision({});
    expect(await v.analyze(photo, step('MODEM_SERIAL'), { napCode: 'NAP-01' })).toEqual(answer);
    const [request] = create.mock.calls[0];
    expect(request).toMatchObject({
      model: 'claude-haiku-5-5',
      max_tokens: 8000,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: visionJsonSchema } },
    });
    expect(request).not.toHaveProperty('temperature');
  });

  it('labels each guideline reference, then the photo, then the prompt', async () => {
    const { v, create } = vision({});
    await v.analyze(photo, step('LAST_POLE_MIDSPAN'), {});
    const content = create.mock.calls[0][0].messages[0].content as { type: string; text?: string; source?: { data: string } }[];
    expect(content.map((b) => b.text ?? b.type)).toEqual([
      'REFERENCE 1 of 2: an approved example for "Last pole & midspan to house". Do not read values from it.',
      'image',
      'REFERENCE 2 of 2: an approved example for "Last pole & midspan to house". Do not read values from it.',
      'image',
      'PHOTO TO INSPECT:',
      'image',
      expect.stringContaining('"code":"LAST_POLE_MIDSPAN"'),
    ]);
    // The photo is resized to at most 2048 px before it is sent.
    const sent = await sharp(Buffer.from(content[5].source!.data, 'base64')).metadata();
    expect(Math.max(sent.width!, sent.height!)).toBe(2048);
  });

  it('throws on a refusal, a cut-off answer, no answer or an answer of the wrong shape', async () => {
    await expect(vision({ stop_reason: 'refusal' }).v.analyze(photo, step('MODEM_SERIAL'), {})).rejects.toThrow('Claude declined to analyze the photo');
    await expect(vision({ stop_reason: 'max_tokens' }).v.analyze(photo, step('MODEM_SERIAL'), {})).rejects.toThrow('cut off at max_tokens');
    await expect(vision({ content: [{ type: 'thinking', thinking: '' }] }).v.analyze(photo, step('MODEM_SERIAL'), {})).rejects.toThrow('Claude returned no answer');
    await expect(vision({ content: [{ type: 'text', text: '{"findings": "nope"}' }] }).v.analyze(photo, step('MODEM_SERIAL'), {})).rejects.toThrow();
  });

  it('refuses to run with AI off', async () => {
    vi.stubEnv('VERIFI_AI_ENABLED', 'false');
    const { v, create } = vision({});
    await expect(v.analyze(photo, step('MODEM_SERIAL'), {})).rejects.toThrow('Claude AI is not enabled or configured.');
    expect(create).not.toHaveBeenCalled();
  });

  it('records token usage with the recorder in scope', async () => {
    const record = vi.fn().mockResolvedValue(undefined);
    await withAiUsage(record, () => vision({}).v.analyze(photo, step('MODEM_SERIAL'), {}));
    await vi.waitFor(() => expect(record).toHaveBeenCalledWith('verification', 'claude-haiku-5-5', { input_tokens: 1200, output_tokens: 300 }));
  });
});
