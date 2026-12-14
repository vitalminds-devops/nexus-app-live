import { DynamicModule, Global, Module } from '@nestjs/common';
import { LocalDisk, S3Disk, StorageModule } from '@nestjs/storage';
import { resolve } from 'node:path';
import { AuthModule } from './auth/auth.module.js';
import { CollectionsModule } from './collections/collections.module.js';
import { BusinessCenterModule } from './business-center/business-center.module.js';
import { ENV, type Env } from './config/env.js';
import { CustomersModule } from './customers/customers.module.js';
import { DispatchModule } from './dispatch/dispatch.module.js';
import { FilesModule } from './files/files.module.js';
import { MAX_IBAS_UPLOAD_BYTES } from './files/files.service.js';
import { JobOrdersModule } from './job-orders/job-orders.module.js';
import { LeadsModule } from './leads/leads.module.js';
import { LocationsModule } from './locations/locations.module.js';
import { NetworkModule } from './network/network.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RoleRestrictionsModule } from './role-restrictions/role-restrictions.module.js';
import { ReferenceDataModule } from './reference-data/reference-data.module.js';
import { TenantsModule } from './tenants/tenants.module.js';
import { ToolDeclarationsModule } from './tool-declarations/tool-declarations.module.js';
import { UsersModule } from './users/users.module.js';
import { VerifiModule } from './verifi/verifi.module.js';
import { WarehouseModule } from './warehouse/warehouse.module.js';

@Global()
@Module({})
class EnvModule {
  static forRoot(env: Env): DynamicModule {
    return { module: EnvModule, providers: [{ provide: ENV, useValue: env }], exports: [ENV] };
  }
}

function privateDisk(env: Env) {
  if (env.uploadsDir) return new LocalDisk({ root: resolve(env.uploadsDir) });
  const { bucket, accessKeyId, secretAccessKey, endpoint, region } = env.s3!;
  return new S3Disk({
    bucket, region, endpoint, forcePathStyle: !!endpoint, credentials: { accessKeyId, secretAccessKey },
    timeout: '15s',
    // Upload bodies are already buffered. Keep accepted Collections uploads in one cancellable PUT.
    multipart: { partSize: MAX_IBAS_UPLOAD_BYTES },
  });
}

@Module({})
export class AppModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      imports: [
        EnvModule.forRoot(env),
        PrismaModule,
        // One private disk (0006): a local directory when UPLOADS_DIR is set, else the S3 bucket. Never served statically;
        // files only leave through the authenticated download routes. A custom S3 endpoint (MinIO) needs path-style URLs.
        StorageModule.forRootAsync({
          useFactory: () => ({ disks: { private: privateDisk(env) } }),
        }),
        AuthModule,
        TenantsModule,
        UsersModule,
        RoleRestrictionsModule,
        CustomersModule,
        JobOrdersModule,
        ReferenceDataModule,
        LeadsModule,
        LocationsModule,
        FilesModule,
        DispatchModule,
        WarehouseModule,
        ToolDeclarationsModule,
        BusinessCenterModule,
        NetworkModule,
        CollectionsModule,
        ReportsModule,
        VerifiModule,
      ],
    };
  }
}
