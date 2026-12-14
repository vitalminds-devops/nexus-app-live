import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { AuthUser } from '../../auth/auth-user.js';
import { CURRENT_USER_PORT, type CurrentUserPort, type VerifiUser } from '../ports/current-user.port.js';

/** Runs after the global AuthGuard and its @Permission('VERIFI', …) check: resolves the VeriFi user or refuses with 403. */
@Injectable()
export class VerifiAuthGuard implements CanActivate {
  constructor(@Inject(CURRENT_USER_PORT) private readonly users: CurrentUserPort) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<{ user?: AuthUser; verifiUser?: VerifiUser }>();
    const user = req.user && (await this.users.resolve(req.user.id));
    if (!user) throw new ForbiddenException();
    req.verifiUser = user;
    return true;
  }
}
