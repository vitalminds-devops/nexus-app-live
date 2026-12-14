import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { VerifiUser } from '../ports/current-user.port.js';

/** The user VerifiAuthGuard resolved. */
export const CurrentVerifiUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): VerifiUser => ctx.switchToHttp().getRequest().verifiUser,
);
