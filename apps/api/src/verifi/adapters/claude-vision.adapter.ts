import { Inject, Injectable } from '@nestjs/common';
import type { Requirement } from '@nexus/verifi-shared';
import { withAiUsage } from '../integrations/ai-usage.js';
import { ClaudeVision } from '../integrations/claude.js';
import { aiPolicy } from '../integrations/policy.js';
import { PROMPT_VERSION } from '../integrations/prompts/evidence.js';
import type { VisionPort, VisionUsage } from '../ports/vision.port.js';
import { VERIFI_CONFIG, type VerifiConfig } from '../verifi.config.js';

/** VisionPort on Appendix A12's ClaudeVision, unchanged. */
@Injectable()
export class ClaudeVisionAdapter implements VisionPort {
  private vision?: ClaudeVision;

  constructor(@Inject(VERIFI_CONFIG) private readonly config: VerifiConfig) {}

  enabled() {
    return this.config.aiEnabled && !!this.config.anthropicApiKey;
  }

  async analyze(image: Buffer, requirement: Requirement, context: Record<string, unknown>, recordUsage: (usage: VisionUsage) => Promise<void>) {
    // Created on first use: its SDK client needs the API key, which a disabled setup doesn't have.
    this.vision ??= new ClaudeVision();
    const vision = this.vision;
    const result = await withAiUsage(
      (purpose, model, usage) => recordUsage({ purpose, model, inputTokens: usage.input_tokens, outputTokens: usage.output_tokens }),
      () => vision.analyze(image, requirement, context),
    );
    return { result, provider: 'claude', model: aiPolicy.model, promptVersion: PROMPT_VERSION };
  }
}
