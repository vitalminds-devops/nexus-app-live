// Copied from docs/verifi/verifi-rebuild.md Appendix A12; only import paths changed.
import Anthropic from '@anthropic-ai/sdk';
import { visionResultSchema, type Requirement, type VisionResult } from '@nexus/verifi-shared';
import { env, guidelineFiles, referencesRoot } from './env.js';
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PROMPT_VERSION, buildEvidencePrompt } from './prompts/evidence.js';
import { log } from './log.js';
import { aiPolicy } from './policy.js';
import { recordAiUsage } from './ai-usage.js';
export interface VisionProvider {
  analyze(
    image: Buffer,
    requirement: Requirement,
    context: Record<string, unknown>,
  ): Promise<VisionResult>;
}
const nullable = (type: string) => ({ type: [type, 'null'] });
// Mirrors visionResultSchema; Claude's structured outputs guarantee JSON in this shape.
export const visionJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['findings', 'extracted', 'summary', 'suggestion'],
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['key', 'result', 'explanation'],
        properties: {
          key: { type: 'string' },
          result: { type: 'string', enum: ['PASS', 'FAIL', 'UNCERTAIN'] },
          explanation: { type: 'string' },
        },
      },
    },
    extracted: {
      type: 'object',
      additionalProperties: false,
      required: [
        'napCode',
        'portNumber',
        'serialNumber',
        'downloadMbps',
        'wavelength',
        'powerDbm',
        'connectionMethod',
      ],
      properties: {
        napCode: nullable('string'),
        portNumber: nullable('string'),
        serialNumber: nullable('string'),
        downloadMbps: nullable('number'),
        wavelength: nullable('number'),
        powerDbm: nullable('number'),
        connectionMethod: { type: 'string', enum: ['LAN', 'WIFI', 'UNKNOWN'] },
      },
    },
    summary: { type: 'string' },
    suggestion: { type: 'string' },
  },
};
// Guideline images never change at runtime, so each is shrunk once and kept.
const referenceCache = new Map<number, Promise<string>>();
function referenceImage(n: number) {
  let cached = referenceCache.get(n);
  if (!cached) {
    cached = readFile(path.join(referencesRoot, guidelineFiles[n] ?? ''))
      .then((file) =>
        sharp(file)
          .resize(aiPolicy.referenceImageEdge, aiPolicy.referenceImageEdge, {
            fit: 'inside',
            withoutEnlargement: true,
          })
          .jpeg({ quality: 80 })
          .toBuffer(),
      )
      .then((b) => b.toString('base64'));
    cached.catch(() => referenceCache.delete(n));
    referenceCache.set(n, cached);
  }
  return cached;
}
const jpeg = (data: string) =>
  ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }) as const;
export class ClaudeVision implements VisionProvider {
  private client = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    timeout: aiPolicy.timeoutMs,
    maxRetries: aiPolicy.retries,
  });
  async analyze(image: Buffer, requirement: Requirement, context: Record<string, unknown>) {
    if (!env.AI_ENABLED || !env.ANTHROPIC_API_KEY)
      throw new Error('Claude AI is not enabled or configured.');
    const safeImage = await sharp(image)
      .rotate()
      .resize(aiPolicy.maxImageEdge, aiPolicy.maxImageEdge, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: aiPolicy.imageQuality })
      .toBuffer();
    const prompt = buildEvidencePrompt(requirement, context);
    const references = await Promise.all(requirement.references.map(referenceImage));
    const startedAt = Date.now();
    const response = await this.client.messages.create({
      model: aiPolicy.model,
      max_tokens: aiPolicy.maxTokens,
      system: prompt.system,
      output_config: {
        effort: aiPolicy.effort,
        format: { type: 'json_schema', schema: visionJsonSchema },
      },
      messages: [
        {
          role: 'user',
          content: [
            ...references.flatMap((data, i) => [
              {
                type: 'text' as const,
                text: `REFERENCE ${i + 1} of ${references.length}: an approved example for "${requirement.title}". Do not read values from it.`,
              },
              jpeg(data),
            ]),
            { type: 'text', text: 'PHOTO TO INSPECT:' },
            jpeg(safeImage.toString('base64')),
            { type: 'text', text: prompt.user },
          ],
        },
      ],
    });
    log.info(
      {
        provider: 'claude',
        model: aiPolicy.model,
        promptVersion: PROMPT_VERSION,
        latencyMs: Date.now() - startedAt,
        promptTokens: response.usage.input_tokens,
        completionTokens: response.usage.output_tokens,
        stopReason: response.stop_reason,
      },
      'Vision analysis completed',
    );
    void recordAiUsage('verification', aiPolicy.model, response.usage);
    if (response.stop_reason === 'refusal') throw new Error('Claude declined to analyze the photo');
    if (response.stop_reason === 'max_tokens')
      throw new Error('Claude response was cut off at max_tokens');
    // A response can begin with thinking blocks; the answer is the text block.
    const text = response.content.find((b) => b.type === 'text')?.text;
    if (!text) throw new Error('Claude returned no answer');
    return visionResultSchema.parse(JSON.parse(text));
  }
}
