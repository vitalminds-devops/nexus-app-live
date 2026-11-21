import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { ENV, type Env } from '../config/env.js';

/**
 * The adapter sends DateTime values without an offset, so the server reads them in its session time zone.
 * Pinning the session to UTC keeps stored instants right on any server, and makes AT TIME ZONE / ::date in raw SQL correct.
 */
export const PG_SESSION = { options: '-c TimeZone=UTC' } as const;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(ENV) env: Env) {
    super({ adapter: new PrismaPg({ connectionString: env.databaseUrl, ...PG_SESSION }) });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
