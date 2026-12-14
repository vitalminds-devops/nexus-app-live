import { Module } from '@nestjs/common';
import { CrmCurrentUserAdapter } from '../adapters/crm-current-user.adapter.js';
import { CrmJobOrdersAdapter } from '../adapters/crm-job-orders.adapter.js';
import { CURRENT_USER_PORT } from '../ports/current-user.port.js';
import { JOB_ORDERS_PORT } from '../ports/job-orders.port.js';
import { VerifiAccessRepository } from './verifi-access.repository.js';
import { VerifiAuthGuard } from './verifi-auth.guard.js';
import { VerifiJobAccessService } from './verifi-job-access.service.js';

/** Who may use VeriFi and which jobs they may reach. VeriFi feature modules import it. */
@Module({
  providers: [
    VerifiAccessRepository,
    VerifiJobAccessService,
    VerifiAuthGuard,
    { provide: CURRENT_USER_PORT, useClass: CrmCurrentUserAdapter },
    { provide: JOB_ORDERS_PORT, useClass: CrmJobOrdersAdapter },
  ],
  exports: [VerifiJobAccessService, VerifiAuthGuard, CURRENT_USER_PORT, JOB_ORDERS_PORT],
})
export class VerifiAccessModule {}
