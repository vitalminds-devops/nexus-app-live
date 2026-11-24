import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { setAuthRateLimitMultiplier } from './auth/rate-limit.js';
import type { Env } from './config/env.js';

export function configureApp(app: NestExpressApplication, env: Env) {
  // Large deliveries (2,000 serials with MACs) exceed express's 100 KB default.
  app.useBodyParser('json', { limit: '1mb' });
  setAuthRateLimitMultiplier(env.authRateLimitMultiplier);
  app.use(cookieParser());
  app.enableCors({ origin: env.webOrigin, credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
}
