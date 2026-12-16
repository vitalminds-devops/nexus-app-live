import { Module } from '@nestjs/common';
import { VerifiAccessModule } from './access/verifi-access.module.js';
import { VerifiDispatchModule } from './dispatch/dispatch.module.js';
import { VerifiJobsModule } from './jobs/jobs.module.js';
import { VerifiManagementModule } from './management/management.module.js';
import { VerifiPhotosModule } from './photos/photos.module.js';
import { VerifiSarModule } from './sar/sar.module.js';
import { loadVerifiConfig, VERIFI_CONFIG } from './verifi.config.js';
import { VerifiVerificationModule } from './verification/verification.module.js';

/** VeriFi photo verification (docs/verifi/verifi-rebuild.md). Ports are bound to adapters as each milestone adds one. */
@Module({
  imports: [
    VerifiAccessModule,
    VerifiJobsModule,
    VerifiPhotosModule,
    VerifiVerificationModule,
    VerifiDispatchModule,
    VerifiSarModule,
    VerifiManagementModule,
  ],
  // Built while the app starts, so an invalid VERIFI_* value stops the API before it listens.
  providers: [{ provide: VERIFI_CONFIG, useFactory: () => loadVerifiConfig() }],
  exports: [VERIFI_CONFIG],
})
export class VerifiModule {}
