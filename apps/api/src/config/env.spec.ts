import { loadEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgresql://x',
  JWT_SECRET: 'x'.repeat(32),
  COOKIE_DOMAIN: 'localhost',
  WEB_ORIGIN: 'http://localhost:3001',
};

describe('loadEnv', () => {
  it('fails on any missing required variable', () => {
    expect(() => loadEnv({ ...valid, JWT_SECRET: undefined })).toThrow(/JWT_SECRET/);
    expect(() => loadEnv({})).toThrow(/DATABASE_URL, JWT_SECRET, COOKIE_DOMAIN, WEB_ORIGIN/);
  });

  it('rejects a short JWT secret', () => {
    expect(() => loadEnv({ ...valid, JWT_SECRET: 'short' })).toThrow(/32 bytes/);
  });

  it('loads a valid env', () => {
    expect(loadEnv(valid).port).toBe(3000);
  });
});
