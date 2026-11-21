import { DynamicModule, Global, Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { ENV, type Env } from './config/env.js';
import { CustomersModule } from './customers/customers.module.js';
import { JobOrdersModule } from './job-orders/job-orders.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RoleRestrictionsModule } from './role-restrictions/role-restrictions.module.js';
import { TenantsModule } from './tenants/tenants.module.js';
import { UsersModule } from './users/users.module.js';

@Global()
@Module({})
class EnvModule {
  static forRoot(env: Env): DynamicModule {
    return { module: EnvModule, providers: [{ provide: ENV, useValue: env }], exports: [ENV] };
  }
}

@Module({})
export class AppModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      imports: [EnvModule.forRoot(env), PrismaModule, AuthModule, TenantsModule, UsersModule, RoleRestrictionsModule, CustomersModule, JobOrdersModule],
    };
  }
}
