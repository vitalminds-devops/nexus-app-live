import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ENV, type Env } from '../config/env.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';

@Module({
  imports: [
    JwtModule.registerAsync({ inject: [ENV], useFactory: (env: Env) => ({ secret: env.jwtSecret }) }),
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
      // AuthGuard runs first, so signed-in callers are tracked per user; login per IP + login name (0005).
      getTracker: (req: Record<string, any>) =>
        req.user?.id ?? `${req.ip}|${String(req.body?.login ?? '').toLowerCase()}`,
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    // Order matters: authentication first, then rate limiting.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AuthModule {}
