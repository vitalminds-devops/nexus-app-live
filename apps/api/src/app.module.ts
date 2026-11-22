import { DynamicModule, Global, Module } from '@nestjs/common';
import { S3Disk, StorageModule } from '@nestjs/storage';
import { AuthModule } from './auth/auth.module.js';
import { CollectionsModule } from './collections/collections.module.js';
import { BusinessCenterModule } from './business-center/business-center.module.js';
import { ENV, type Env } from './config/env.js';
import { CustomersModule } from './customers/customers.module.js';
import { DispatchModule } from './dispatch/dispatch.module.js';
import { FilesModule } from './files/files.module.js';
import { JobOrdersModule } from './job-orders/job-orders.module.js';
import { LeadsModule } from './leads/leads.module.js';
import { NetworkModule } from './network/network.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RoleRestrictionsModule } from './role-restrictions/role-restrictions.module.js';
import { ReferenceDataModule } from './reference-data/reference-data.module.js';
import { TenantsModule } from './tenants/tenants.module.js';
import { ToolDeclarationsModule } from './tool-declarations/tool-declarations.module.js';
import { UsersModule } from './users/users.module.js';
import { WarehouseModule } from './warehouse/warehouse.module.js';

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
    const { bucket, accessKeyId, secretAccessKey, endpoint, region } = env.s3;
    return {
      module: AppModule,
      imports: [
        EnvModule.forRoot(env),
        PrismaModule,
        // One private bucket (0006). A custom endpoint means MinIO or another self-hosted store, which needs path-style URLs.
        StorageModule.forRootAsync({
          useFactory: () => ({
            disks: { private: new S3Disk({ bucket, region, endpoint, forcePathStyle: !!endpoint, credentials: { accessKeyId, secretAccessKey } }) },
          }),
        }),
        AuthModule,
        TenantsModule,
        UsersModule,
        RoleRestrictionsModule,
        CustomersModule,
        JobOrdersModule,
        ReferenceDataModule,
        LeadsModule,
        FilesModule,
        DispatchModule,
        WarehouseModule,
        ToolDeclarationsModule,
        BusinessCenterModule,
        NetworkModule,
        CollectionsModule,
        ReportsModule,
      ],
    };
  }
}
