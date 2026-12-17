import { Module } from '@nestjs/common';
import { VerifiAccessModule } from '../access/verifi-access.module.js';
import { VerifiSarModule } from '../sar/sar.module.js';
import { VerifiConfigModule } from '../verifi-config.module.js';
import { ManagementController } from './management.controller.js';
import { ManagementRepository } from './management.repository.js';
import { ManagementService } from './management.service.js';

@Module({
  imports: [VerifiAccessModule, VerifiConfigModule, VerifiSarModule],
  controllers: [ManagementController],
  providers: [ManagementRepository, ManagementService],
})
export class VerifiManagementModule {}
