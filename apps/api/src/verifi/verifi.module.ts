import { Module } from '@nestjs/common';
import { VerifiAccessModule } from './access/verifi-access.module.js';
import { VerifiDispatchModule } from './dispatch/dispatch.module.js';
import { VerifiJobsModule } from './jobs/jobs.module.js';
import { VerifiManagementModule } from './management/management.module.js';
import { VerifiPhotosModule } from './photos/photos.module.js';
import { VerifiSarModule } from './sar/sar.module.js';
import { VerifiConfigModule } from './verifi-config.module.js';
import { VerifiVerificationModule } from './verification/verification.module.js';

/** VeriFi photo verification (docs/verifi/verifi-rebuild.md, decision 0013). */
@Module({
  imports: [
    VerifiConfigModule,
    VerifiAccessModule,
    VerifiJobsModule,
    VerifiPhotosModule,
    VerifiVerificationModule,
    VerifiDispatchModule,
    VerifiSarModule,
    VerifiManagementModule,
  ],
  exports: [VerifiConfigModule],
})
export class VerifiModule {}
