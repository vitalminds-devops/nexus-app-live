import { Module } from '@nestjs/common';
import { VerifiAccessModule } from '../access/verifi-access.module.js';
import { VerifiJobsModule } from '../jobs/jobs.module.js';
import { DispatchController } from './dispatch.controller.js';
import { DispatchService } from './dispatch.service.js';

@Module({
  imports: [VerifiAccessModule, VerifiJobsModule],
  controllers: [DispatchController],
  providers: [DispatchService],
})
export class VerifiDispatchModule {}
