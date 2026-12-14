import { Module } from '@nestjs/common';
import { VerifiAdaptersModule } from '../adapters/verifi-adapters.module.js';
import { VerifiAccessRepository } from './verifi-access.repository.js';
import { VerifiAuthGuard } from './verifi-auth.guard.js';
import { VerifiJobAccessService } from './verifi-job-access.service.js';

/** Who may use VeriFi and which jobs they may reach. VeriFi feature modules import it. */
@Module({
  imports: [VerifiAdaptersModule],
  providers: [VerifiAccessRepository, VerifiJobAccessService, VerifiAuthGuard],
  exports: [VerifiJobAccessService, VerifiAuthGuard, VerifiAdaptersModule],
})
export class VerifiAccessModule {}
