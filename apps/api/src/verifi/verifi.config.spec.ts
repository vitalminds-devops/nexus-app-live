import { Test } from '@nestjs/testing';
import { loadVerifiConfig, VERIFI_CONFIG } from './verifi.config.js';
import { VerifiConfigModule } from './verifi-config.module.js';

describe('loadVerifiConfig', () => {
  it('uses the guide defaults', () => {
    expect(loadVerifiConfig({})).toEqual({
      maxUploadMb: 15,
      aiEnabled: false,
      anthropicApiKey: '',
      anthropicModel: 'claude-haiku-5-5',
      aiMonthlyTokenBudget: 0,
      retakeLimitEnabled: true,
      siteRadiusMeters: 200,
      retentionDays: 365,
    });
  });

  it('reads valid values', () => {
    const config = loadVerifiConfig({
      VERIFI_MAX_UPLOAD_MB: '30',
      VERIFI_AI_ENABLED: 'true',
      VERIFI_ANTHROPIC_API_KEY: 'key',
      VERIFI_RETAKE_LIMIT_ENABLED: 'false',
      VERIFI_SITE_RADIUS_METERS: '0',
    });
    expect(config).toMatchObject({ maxUploadMb: 30, aiEnabled: true, retakeLimitEnabled: false, siteRadiusMeters: 0 });
  });

  it.each([
    ['VERIFI_MAX_UPLOAD_MB', '31'],
    ['VERIFI_MAX_UPLOAD_MB', '0'],
    ['VERIFI_MAX_UPLOAD_MB', '1.5'],
    ['VERIFI_MAX_UPLOAD_MB', ''],
    ['VERIFI_AI_ENABLED', 'yes'],
    ['VERIFI_RETAKE_LIMIT_ENABLED', '1'],
    ['VERIFI_SITE_RADIUS_METERS', '-1'],
    ['VERIFI_RETENTION_DAYS', '0'],
    ['VERIFI_AI_MONTHLY_TOKEN_BUDGET', 'lots'],
    ['VERIFI_ANTHROPIC_MODEL', ' '],
  ])('rejects %s=%j', (key, value) => {
    expect(() => loadVerifiConfig({ [key]: value })).toThrow(key);
  });

  it('requires an API key when AI is enabled', () => {
    expect(() => loadVerifiConfig({ VERIFI_AI_ENABLED: 'true' })).toThrow(/VERIFI_ANTHROPIC_API_KEY/);
  });
});

// VerifiModule imports VerifiConfigModule, so this is what stops the API at startup.
describe('VerifiConfigModule startup', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('fails to start on an invalid VERIFI_* value', async () => {
    vi.stubEnv('VERIFI_MAX_UPLOAD_MB', '99');
    await expect(Test.createTestingModule({ imports: [VerifiConfigModule] }).compile()).rejects.toThrow(/VERIFI_MAX_UPLOAD_MB/);
  });

  it('provides the config when valid', async () => {
    const app = await Test.createTestingModule({ imports: [VerifiConfigModule] }).compile();
    expect(app.get(VERIFI_CONFIG).maxUploadMb).toBe(15);
  });
});
