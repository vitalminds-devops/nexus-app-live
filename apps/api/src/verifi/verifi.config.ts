// VeriFi settings (docs/verifi/verifi-rebuild.md § 13). The only place VeriFi reads process.env.
export interface VerifiConfig {
  maxUploadMb: number;
  aiEnabled: boolean;
  anthropicApiKey: string;
  anthropicModel: string;
  /** Display only. */
  aiMonthlyTokenBudget: number;
  retakeLimitEnabled: boolean;
  /** 0 turns the site distance check off. */
  siteRadiusMeters: number;
  retentionDays: number;
}

export const VERIFI_CONFIG = Symbol('VERIFI_CONFIG');

function int(source: NodeJS.ProcessEnv, key: string, fallback: number, min: number, max = Number.MAX_SAFE_INTEGER) {
  const raw = source[key];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (raw.trim() === '' || !Number.isInteger(value) || value < min || value > max)
    throw new Error(`${key} must be an integer from ${min}${max === Number.MAX_SAFE_INTEGER ? '' : ` to ${max}`}`);
  return value;
}

function bool(source: NodeJS.ProcessEnv, key: string, fallback: boolean) {
  const raw = source[key];
  if (raw === undefined) return fallback;
  if (raw !== 'true' && raw !== 'false') throw new Error(`${key} must be true or false`);
  return raw === 'true';
}

/** Throws on an invalid value, so the API refuses to start (no silent fallbacks). */
export function loadVerifiConfig(source: NodeJS.ProcessEnv = process.env): VerifiConfig {
  const aiEnabled = bool(source, 'VERIFI_AI_ENABLED', false);
  const anthropicApiKey = source.VERIFI_ANTHROPIC_API_KEY ?? '';
  if (aiEnabled && !anthropicApiKey) throw new Error('VERIFI_ANTHROPIC_API_KEY is required when VERIFI_AI_ENABLED=true');
  const anthropicModel = source.VERIFI_ANTHROPIC_MODEL ?? 'claude-haiku-5-5';
  if (!anthropicModel.trim()) throw new Error('VERIFI_ANTHROPIC_MODEL must not be empty');
  return {
    maxUploadMb: int(source, 'VERIFI_MAX_UPLOAD_MB', 15, 1, 30),
    aiEnabled,
    anthropicApiKey,
    anthropicModel,
    aiMonthlyTokenBudget: int(source, 'VERIFI_AI_MONTHLY_TOKEN_BUDGET', 0, 0),
    retakeLimitEnabled: bool(source, 'VERIFI_RETAKE_LIMIT_ENABLED', true),
    siteRadiusMeters: int(source, 'VERIFI_SITE_RADIUS_METERS', 200, 0),
    retentionDays: int(source, 'VERIFI_RETENTION_DAYS', 365, 1),
  };
}
