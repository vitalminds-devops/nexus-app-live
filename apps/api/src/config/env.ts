// Required configuration. The API refuses to start without it; there are no fallbacks (0005).
export interface Env {
  databaseUrl: string;
  jwtSecret: string;
  cookieDomain: string;
  webOrigin: string;
  port: number;
  /** Private S3-compatible bucket for uploads (0006). `endpoint` is unset for AWS itself. */
  s3: { bucket: string; accessKeyId: string; secretAccessKey: string; endpoint?: string; region?: string };
}

const REQUIRED = ['DATABASE_URL', 'JWT_SECRET', 'COOKIE_DOMAIN', 'WEB_ORIGIN', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'];

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const missing = REQUIRED.filter((k) => !source[k]);
  if (missing.length) throw new Error(`Missing required env: ${missing.join(', ')}`);
  if (Buffer.byteLength(source.JWT_SECRET!) < 32) throw new Error('JWT_SECRET must be at least 32 bytes');
  return {
    databaseUrl: source.DATABASE_URL!,
    jwtSecret: source.JWT_SECRET!,
    cookieDomain: source.COOKIE_DOMAIN!,
    webOrigin: source.WEB_ORIGIN!,
    port: Number(source.PORT ?? 3000),
    s3: {
      bucket: source.S3_BUCKET!,
      accessKeyId: source.S3_ACCESS_KEY_ID!,
      secretAccessKey: source.S3_SECRET_ACCESS_KEY!,
      endpoint: source.S3_ENDPOINT || undefined,
      region: source.S3_REGION || undefined,
    },
  };
}

export const ENV = Symbol('ENV');
