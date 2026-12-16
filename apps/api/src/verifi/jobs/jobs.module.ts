import { Module } from '@nestjs/common';
import { VerifiAccessModule } from '../access/verifi-access.module.js';
import { JobsRepository } from './jobs.repository.js';
import { JobsService } from './jobs.service.js';

@Module({
  imports: [VerifiAccessModule],
  providers: [JobsRepository, JobsService],
  exports: [JobsService],
})
export class VerifiJobsModule {}
