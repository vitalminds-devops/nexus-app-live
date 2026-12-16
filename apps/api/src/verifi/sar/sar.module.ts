import { Module } from '@nestjs/common';
import { VerifiAdaptersModule } from '../adapters/verifi-adapters.module.js';
import { SarService } from './sar.service.js';

/** The Nexus SAR, read-only (decision 0013 § 4). No VeriFi SAR tables, schema or PDF. */
@Module({
  imports: [VerifiAdaptersModule],
  providers: [SarService],
  exports: [SarService],
})
export class VerifiSarModule {}
