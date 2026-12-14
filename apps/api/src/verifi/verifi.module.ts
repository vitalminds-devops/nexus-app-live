import { Module } from '@nestjs/common';
import { VerifiDispatchModule } from './dispatch/dispatch.module.js';
import { VerifiJobsModule } from './jobs/jobs.module.js';
import { VerifiManagementModule } from './management/management.module.js';
import { VerifiPhotosModule } from './photos/photos.module.js';
import { VerifiSarModule } from './sar/sar.module.js';
import { VerifiVerificationModule } from './verification/verification.module.js';

/** VeriFi photo verification (docs/verifi/verifi-rebuild.md). Ports are bound to adapters as each milestone adds one. */
@Module({
  imports: [
    VerifiJobsModule,
    VerifiPhotosModule,
    VerifiVerificationModule,
    VerifiDispatchModule,
    VerifiSarModule,
    VerifiManagementModule,
  ],
})
export class VerifiModule {}
