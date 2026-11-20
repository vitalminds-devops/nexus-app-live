// Required configuration. The API refuses to start without it; there are no fallbacks (0005).
export interface Env {
  databaseUrl: string;
  jwtSecret: string;
  cookieDomain: string;
  webOrigin: string;
  port: number;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const missing = ['DATABASE_URL', 'JWT_SECRET', 'COOKIE_DOMAIN', 'WEB_ORIGIN'].filter((k) => !source[k]);
  if (missing.length) throw new Error(`Missing required env: ${missing.join(', ')}`);
  if (Buffer.byteLength(source.JWT_SECRET!) < 32) throw new Error('JWT_SECRET must be at least 32 bytes');
  return {
    databaseUrl: source.DATABASE_URL!,
    jwtSecret: source.JWT_SECRET!,
    cookieDomain: source.COOKIE_DOMAIN!,
    webOrigin: source.WEB_ORIGIN!,
    port: Number(source.PORT ?? 3000),
  };
}

export const ENV = Symbol('ENV');
