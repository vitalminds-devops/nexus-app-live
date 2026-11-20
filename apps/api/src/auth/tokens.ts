import { createHash, randomBytes } from 'node:crypto';

export const ACCESS_TOKEN_ISSUER = 'nexus-api';
export const ACCESS_TOKEN_AUDIENCE = 'nexus-web';
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const REFRESH_COOKIE = 'nx_rt';

export interface AccessTokenClaims {
  sub: string;
  tv: number;
}

export function newRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
