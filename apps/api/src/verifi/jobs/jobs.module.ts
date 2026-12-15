import { Module } from '@nestjs/common';
import { VerifiAccessModule } from '../access/verifi-access.module.js';
import { VerifiSarModule } from '../sar/sar.module.js';
import { VerifiConfigModule } from '../verifi-config.module.js';
import { JobsController } from './jobs.controller.js';
import { JobsRepository } from './jobs.repository.js';
import { JobsService } from './jobs.service.js';

@Module({
  imports: [VerifiAccessModule, VerifiConfigModule, VerifiSarModule],
  controllers: [JobsController],
  providers: [JobsRepository, JobsService],
  exports: [JobsService],
})
export class VerifiJobsModule {}
