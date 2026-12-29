import { HttpAdapterHost } from '@nestjs/core';
import { DbConflictFilter } from './common/db-conflict.filter.js';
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
  // Date only: VeriFi's phone reads the server clock from it to correct offline capture times (0013 § 19).
  app.enableCors({ origin: env.webOrigin, credentials: true, exposedHeaders: ['Date'] });
  app.useGlobalFilters(new DbConflictFilter(app.get(HttpAdapterHost).httpAdapter));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
}
