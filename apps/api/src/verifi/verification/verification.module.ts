import { Module } from '@nestjs/common';
import { VerifiAccessModule } from '../access/verifi-access.module.js';
import { VerifiConfigModule } from '../verifi-config.module.js';
import { VerificationProcessor } from './verification.processor.js';
import { VerificationRepository } from './verification.repository.js';
import { VerificationService } from './verification.service.js';

@Module({
  imports: [VerifiAccessModule, VerifiConfigModule],
  providers: [VerificationRepository, VerificationService, VerificationProcessor],
  exports: [VerificationService, VerificationProcessor],
})
export class VerifiVerificationModule {}
