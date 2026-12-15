// Copied from docs/verifi/verifi-rebuild.md Appendix A11; only import paths changed.
import { env } from './env.js';
// Every tunable that can change an AI verdict lives here, not in the adapter.
// Claude Haiku 5.5 rejects non-default temperature; output is constrained by the JSON schema instead.
export const aiPolicy = {
  model: env.ANTHROPIC_MODEL,
  effort: 'medium',
  // Room for adaptive thinking plus the JSON answer.
  maxTokens: 8000,
  timeoutMs: 90_000,
  retries: 1,
  maxImageEdge: 2048,
  // Guideline examples only show framing, so a smaller copy keeps the request cheap.
  referenceImageEdge: 1024,
  imageQuality: 90,
} as const;
