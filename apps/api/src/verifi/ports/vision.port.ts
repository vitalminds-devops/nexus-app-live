import type { Requirement, VisionResult } from '@nexus/verifi-shared';

export const VISION_PORT = Symbol('VISION_PORT');

export interface VisionUsage {
  purpose: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface VisionAnalysis {
  result: VisionResult;
  provider: string;
  model: string;
  promptVersion: string;
}

/** The AI photo check (section 6.4, Appendix A12). */
export interface VisionPort {
  /** False when AI is off or has no API key: nothing is analysed and photos stay PENDING (section 6.4 step 2). */
  enabled(): boolean;
  /** Throws on any provider failure (refusal, cut-off, timeout): the photo stays PENDING and is retried. */
  analyze(
    image: Buffer,
    requirement: Requirement,
    context: Record<string, unknown>,
    recordUsage: (usage: VisionUsage) => Promise<void>,
  ): Promise<VisionAnalysis>;
}
