// Required configuration. The API refuses to start without it; there are no fallbacks (0005).
export interface Env {
  databaseUrl: string;
  jwtSecret: string;
  cookieDomain: string;
  webOrigin: string;
  port: number;
  /** Test-only: scales the login/refresh/change-password limits. 1 in production. */
  authRateLimitMultiplier: number;
  /** Private S3-compatible bucket for uploads (0006). `endpoint` is unset for AWS itself. Absent when `uploadsDir` is set. */
  s3?: { bucket: string; accessKeyId: string; secretAccessKey: string; endpoint?: string; region?: string };
  // shortcut: local-disk uploads for development and single-server setups; use S3 when the API runs on more than one host.
  uploadsDir?: string;
}

const REQUIRED = ['DATABASE_URL', 'JWT_SECRET', 'COOKIE_DOMAIN', 'WEB_ORIGIN'];
const S3_REQUIRED = ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'];

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // Storage is chosen explicitly: UPLOADS_DIR means local disk, otherwise every S3 variable is required.
  const uploadsDir = source.UPLOADS_DIR || undefined;
  const missing = [...REQUIRED, ...(uploadsDir ? [] : S3_REQUIRED)].filter((k) => !source[k]);
  if (missing.length) throw new Error(`Missing required env: ${missing.join(', ')}${uploadsDir ? '' : ' (or set UPLOADS_DIR for local-disk storage)'}`);
  if (Buffer.byteLength(source.JWT_SECRET!) < 32) throw new Error('JWT_SECRET must be at least 32 bytes');
  const rawMultiplier = source.AUTH_RATE_LIMIT_MULTIPLIER;
  const authRateLimitMultiplier = rawMultiplier === undefined ? 1 : Number(rawMultiplier);
  if (rawMultiplier === '' || !Number.isInteger(authRateLimitMultiplier) || authRateLimitMultiplier < 1)
    throw new Error('AUTH_RATE_LIMIT_MULTIPLIER must be a positive integer');
  return {
    databaseUrl: source.DATABASE_URL!,
    jwtSecret: source.JWT_SECRET!,
    cookieDomain: source.COOKIE_DOMAIN!,
    webOrigin: source.WEB_ORIGIN!,
    port: Number(source.PORT ?? 3000),
    authRateLimitMultiplier,
    uploadsDir,
    s3: uploadsDir
      ? undefined
      : {
          bucket: source.S3_BUCKET!,
          accessKeyId: source.S3_ACCESS_KEY_ID!,
          secretAccessKey: source.S3_SECRET_ACCESS_KEY!,
          endpoint: source.S3_ENDPOINT || undefined,
          region: source.S3_REGION || undefined,
        },
  };
}

export const ENV = Symbol('ENV');
