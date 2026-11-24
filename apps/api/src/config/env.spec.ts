import { loadEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgresql://x',
  JWT_SECRET: 'x'.repeat(32),
  COOKIE_DOMAIN: 'localhost',
  WEB_ORIGIN: 'http://localhost:3001',
  S3_BUCKET: 'nexus',
  S3_ACCESS_KEY_ID: 'key',
  S3_SECRET_ACCESS_KEY: 'secret',
};

describe('loadEnv', () => {
  it('fails on any missing required variable', () => {
    expect(() => loadEnv({ ...valid, JWT_SECRET: undefined })).toThrow(/JWT_SECRET/);
    expect(() => loadEnv({})).toThrow(/DATABASE_URL, JWT_SECRET, COOKIE_DOMAIN, WEB_ORIGIN, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY/);
  });

  it('rejects a short JWT secret', () => {
    expect(() => loadEnv({ ...valid, JWT_SECRET: 'short' })).toThrow(/32 bytes/);
  });

  it('loads a valid env', () => {
    expect(loadEnv(valid).port).toBe(3000);
  });

  it('UPLOADS_DIR switches to local disk and drops the S3 requirement', () => {
    const { S3_BUCKET: _b, S3_ACCESS_KEY_ID: _k, S3_SECRET_ACCESS_KEY: _s, ...noS3 } = valid;
    expect(() => loadEnv(noS3)).toThrow(/S3_BUCKET.*UPLOADS_DIR/);
    expect(loadEnv({ ...noS3, UPLOADS_DIR: './uploads' })).toMatchObject({ uploadsDir: './uploads', s3: undefined });
  });

  it('defaults the auth rate-limit multiplier to 1', () => expect(loadEnv(valid).authRateLimitMultiplier).toBe(1));
  it('accepts a positive integer multiplier', () =>
    expect(loadEnv({ ...valid, AUTH_RATE_LIMIT_MULTIPLIER: '50' }).authRateLimitMultiplier).toBe(50));
  it.each(['0', '-1', '1.5', 'abc', ''])('refuses multiplier %s', (v) =>
    expect(() => loadEnv({ ...valid, AUTH_RATE_LIMIT_MULTIPLIER: v })).toThrow(/AUTH_RATE_LIMIT_MULTIPLIER/));
});
